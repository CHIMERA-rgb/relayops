import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";

const PORT = 4001;
const HOST = "127.0.0.1";
const MAX_BODY_BYTES = 1024 * 1024;
const SIGNATURE_TOLERANCE_SECONDS = 300;

const secret = process.env.RECEIVER_SECRET;

if (!secret) {
  throw new Error("RECEIVER_SECRET is required");
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });

  res.end(JSON.stringify(payload));
}

function verifySignature(body, signatureHeader, timestampHeader) {
  if (
    typeof signatureHeader !== "string" ||
    typeof timestampHeader !== "string" ||
    !/^\d+$/.test(timestampHeader)
  ) {
    return false;
  }

  const timestamp = Number(timestampHeader);

  if (!Number.isSafeInteger(timestamp)) {
    return false;
  }

  const age = Math.abs(Date.now() / 1000 - timestamp);

  if (age > SIGNATURE_TOLERANCE_SECONDS) {
    return false;
  }

  const received = signatureHeader.match(/^t=(\d+),v1=([a-f0-9]{64})$/);

  if (!received || received[1] !== timestampHeader) {
    return false;
  }

  const expected = createHmac("sha256", secret)
    .update(timestampHeader)
    .update(".")
    .update(body)
    .digest();

  const actual = Buffer.from(received[2], "hex");

  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function readRequestBody(req) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);

    totalBytes += buffer.length;

    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error("PAYLOAD_TOO_LARGE");
    }

    chunks.push(buffer);
  }

  return Buffer.concat(chunks).toString("utf8");
}

const server = createServer(async (req, res) => {
  const pathname = new URL(
    req.url ?? "/",
    `http://${req.headers.host ?? "localhost"}`,
  ).pathname;

  if (req.method === "GET" && pathname === "/health") {
    sendJson(res, 200, {
      status: "ok",
      service: "relayops-receiver",
    });
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, {
      error: "METHOD_NOT_ALLOWED",
    });
    return;
  }

  if (pathname !== "/webhook" && pathname !== "/webhook/500") {
    sendJson(res, 404, {
      error: "NOT_FOUND",
    });
    return;
  }

  let body;

  try {
    body = await readRequestBody(req);
  } catch (error) {
    if (error instanceof Error && error.message === "PAYLOAD_TOO_LARGE") {
      sendJson(res, 413, {
        error: "PAYLOAD_TOO_LARGE",
      });
      return;
    }

    sendJson(res, 400, {
      error: "INVALID_REQUEST_BODY",
    });
    return;
  }

  const validSignature = verifySignature(
    body,
    req.headers["x-relayops-signature"],
    req.headers["x-relayops-timestamp"],
  );

  const deliveryId = req.headers["x-relayops-delivery"];
  const eventId = req.headers["x-relayops-event"];
  const eventType = req.headers["x-relayops-event-type"];

  const simulateFailure = pathname === "/webhook/500";
  const statusCode = !validSignature ? 401 : simulateFailure ? 500 : 200;

  console.log(
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        validSignature,
        deliveryId,
        eventId,
        eventType,
        path: pathname,
        simulatedFailure: simulateFailure,
        statusCode,
        body,
      },
      null,
      2,
    ),
  );

  if (!validSignature) {
    sendJson(res, 401, {
      received: false,
      signatureValid: false,
      error: "INVALID_SIGNATURE",
    });
    return;
  }

  if (simulateFailure) {
    sendJson(res, 500, {
      received: true,
      signatureValid: true,
      error: "SIMULATED_SERVER_ERROR",
      message: "This HTTP 500 response is intentional.",
    });
    return;
  }

  sendJson(res, 200, {
    received: true,
    signatureValid: true,
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Webhook receiver listening on http://${HOST}:${PORT}`);
  console.log("Success endpoint: POST /webhook");
  console.log("HTTP 500 test endpoint: POST /webhook/500");
  console.log("Health endpoint: GET /health");
});
