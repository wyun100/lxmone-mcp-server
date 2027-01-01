import assert from "node:assert/strict";
import http from "node:http";
import {
  UnsafePublicUrlError,
  assertSafePublicUrl,
  assertSafePublicUrlAsync,
  isBlockedIp,
  safeFetchPublicImage,
} from "../dist/client.js";

async function runSsrfTests() {
  // 1. Static URL validation must block every loopback/private/mapped/NAT64/trailing-dot/credential bypass
  const blockedUrls = [
    "http://127.0.0.1:8092/health",
    "http://127.0.0.1./health",
    "http://localhost:8092/health",
    "http://localhost.:8092/health",
    "http://LOCALHOST../health",
    "http://sub.localhost:8092/health",
    "http://foo.local./health",
    "http://service.internal./health",
    "http://metadata.google.internal/computeMetadata/v1/",
    "http://[::ffff:7f00:1]:8092/health",
    "http://[::ffff:127.0.0.1]:8092/health",
    "http://[::ffff:a9fe:a9fe]/latest/meta-data/",
    "http://[::]:8092/health",
    "http://[::1]:8092/health",
    "http://[::127.0.0.1]:8092/health",
    "http://[64:ff9b::7f00:1]:8092/health",
    "http://[64:ff9b:1::7f00:1]:8092/health",
    "http://[0:0:0:0:0:ffff:127.0.0.1]:8092/health",
    "http://0.0.0.0:8092/health",
    "http://0177.0.0.1:8092/health",
    "http://2130706433:8092/health",
    "http://0x7f000001:8092/health",
    "http://127.1:8092/health",
    "http://169.254.169.254/latest/meta-data/",
    "http://100.100.100.200/latest/meta-data/",
    "http://192.168.112.1:8092/",
    "http://172.16.0.1/",
    "http://10.0.0.1/",
    "http://[fc00::1]/",
    "http://[fd12:3456::1]/",
    "http://[fe80::1]/",
    "http://[2002:7f00:1::]/",
    "http://x@127.0.0.1:8092/health",
    "https://user:pass@example.com/a.png",
    "file:///etc/passwd",
    "ftp://example.com/a.png",
  ];

  for (const url of blockedUrls) {
    assert.throws(
      () => assertSafePublicUrl(url),
      (err) => err instanceof UnsafePublicUrlError,
      `Expected assertSafePublicUrl to reject: ${url}`
    );
  }
  console.log(`[PASS] assertSafePublicUrl blocked all ${blockedUrls.length} bypass vectors`);

  // 2. Legitimate public URLs pass static check
  const allowedUrls = [
    "https://example.com/image.png",
    "https://cdn.lxmone.xyz/assets/sample.jpg",
    "http://93.184.216.34/photo.webp",
    "https://[2606:2800:220:1:248:1893:25c8:1946]/image.png",
  ];
  for (const url of allowedUrls) {
    assert.equal(typeof assertSafePublicUrl(url), "string");
  }
  console.log(`[PASS] assertSafePublicUrl allowed ${allowedUrls.length} public URLs`);

  // 3. Direct IP classifier checks
  assert.equal(isBlockedIp("127.0.0.1"), true);
  assert.equal(isBlockedIp("::ffff:7f00:1"), true);
  assert.equal(isBlockedIp("64:ff9b::7f00:1"), true);
  assert.equal(isBlockedIp("100.100.100.200"), true);
  assert.equal(isBlockedIp("93.184.216.34"), false);
  assert.equal(isBlockedIp("2606:2800:220:1:248:1893:25c8:1946"), false);
  console.log("[PASS] isBlockedIp CIDR checks");

  // 4. Async DNS resolution guard (nip.io / localtest.me / split-horizon mixed records)
  await assert.rejects(
    () =>
      assertSafePublicUrlAsync("http://127.0.0.1.nip.io:8092/health", async () => [
        { address: "127.0.0.1", family: 4 },
      ]),
    (err) => err instanceof UnsafePublicUrlError
  );
  await assert.rejects(
    () =>
      assertSafePublicUrlAsync("http://localtest.me:8092/health", async () => [
        { address: "::ffff:7f00:1", family: 6 },
      ]),
    (err) => err instanceof UnsafePublicUrlError
  );
  await assert.rejects(
    () =>
      assertSafePublicUrlAsync("https://dual-record.example/img.png", async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "10.0.0.5", family: 4 },
      ]),
    (err) => err instanceof UnsafePublicUrlError
  );
  const okUrl = await assertSafePublicUrlAsync("https://public.example/img.png", async () => [
    { address: "93.184.216.34", family: 4 },
  ]);
  assert.equal(okUrl, "https://public.example/img.png");
  console.log("[PASS] assertSafePublicUrlAsync DNS validation & mixed-record rejection");

  // 5. Real local HTTP server tests: zero-hit on direct loopback, 3xx redirect to loopback blocked,
  //    non-image content-type rejected, oversized body rejected, valid PNG succeeds.
  let privateServerHits = 0;
  const privateServer = http.createServer((req, res) => {
    privateServerHits++;
    if (req.url === "/redirect-to-loopback") {
      res.statusCode = 302;
      res.setHeader("Location", `http://127.0.0.1:${privatePort}/secret`);
      res.end();
      return;
    }
    if (req.url === "/redirect-to-localhost-dot") {
      res.statusCode = 302;
      res.setHeader("Location", `http://localhost.:${privatePort}/secret`);
      res.end();
      return;
    }
    if (req.url === "/json-payload") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ nonImagePayload: "internal-fixture-body" }));
      return;
    }
    if (req.url === "/huge") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "image/png");
      res.end(Buffer.alloc(2048, 0x41));
      return;
    }
    if (req.url === "/valid.png") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "image/png");
      res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      return;
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ status: "ok" }));
  });

  await new Promise((resolve) => privateServer.listen(0, "127.0.0.1", resolve));
  const privatePort = privateServer.address().port;

  try {
    // 5a. Direct loopback, localhost., IPv6-mapped, and DNS->127.0.0.1 must NEVER touch the socket
    for (const url of [
      `http://127.0.0.1:${privatePort}/health`,
      `http://localhost.:${privatePort}/health`,
      `http://[::ffff:7f00:1]:${privatePort}/health`,
      `http://[::]:${privatePort}/health`,
      `http://[64:ff9b::7f00:1]:${privatePort}/health`,
    ]) {
      await assert.rejects(
        () => safeFetchPublicImage(url),
        (err) => err instanceof UnsafePublicUrlError
      );
    }
    await assert.rejects(
      () =>
        safeFetchPublicImage(`http://rebind.example:${privatePort}/health`, {
          lookupFn: async () => [{ address: "127.0.0.1", family: 4 }],
        }),
      (err) => err instanceof UnsafePublicUrlError
    );
    assert.equal(privateServerHits, 0, "Private server must receive 0 requests from blocked URLs");
    console.log("[PASS] safeFetchPublicImage made 0 socket connections to loopback/mapped/NAT64/rebind");

    // 5b. 3xx redirect to loopback / localhost. must be blocked on hop 2 without hitting /secret
    await assert.rejects(
      () =>
        safeFetchPublicImage(`http://127.0.0.1:${privatePort}/redirect-to-loopback`, {
          allowPrivateTargetForUnitTest: true,
        }),
      (err) => err instanceof UnsafePublicUrlError
    );
    await assert.rejects(
      () =>
        safeFetchPublicImage(`http://127.0.0.1:${privatePort}/redirect-to-localhost-dot`, {
          allowPrivateTargetForUnitTest: true,
        }),
      (err) => err instanceof UnsafePublicUrlError
    );
    assert.equal(privateServerHits, 2, "Redirect target /secret must NOT be fetched");
    console.log("[PASS] 302 redirects to 127.0.0.1 and localhost. blocked on hop 2");

    // 5c. Non-image JSON response rejected cleanly
    await assert.rejects(
      () =>
        safeFetchPublicImage(`http://127.0.0.1:${privatePort}/json-payload`, {
          allowPrivateTargetForUnitTest: true,
        }),
      /Failed to fetch public source image URL/
    );
    console.log("[PASS] Non-image application/json response rejected");

    // 5d. Oversized response rejected cleanly
    await assert.rejects(
      () =>
        safeFetchPublicImage(`http://127.0.0.1:${privatePort}/huge`, {
          maxBytes: 1024,
          allowPrivateTargetForUnitTest: true,
        }),
      /Failed to fetch public source image URL/
    );
    console.log("[PASS] Oversized image response aborted cleanly");

    // 5e. Valid PNG response succeeds
    const okImg = await safeFetchPublicImage(`http://127.0.0.1:${privatePort}/valid.png`, {
      maxBytes: 1024,
      allowPrivateTargetForUnitTest: true,
    });
    assert.equal(okImg.mime, "image/png");
    assert.equal(okImg.bytes.length, 4);
    console.log("[PASS] Valid PNG downloaded via pinned-IP fetcher");
  } finally {
    await new Promise((resolve) => privateServer.close(resolve));
  }

  console.log("ALL SSRF SECURITY TESTS PASSED");
}

runSsrfTests().catch((err) => {
  console.error("SSRF SECURITY TEST FAILED:", err);
  process.exit(1);
});
