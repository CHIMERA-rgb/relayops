import { createServer, type Server } from "node:http";

import { prometheusContentType } from "@prometheus-io/client";
import type { WorkerMetrics } from "./metrics.js";

function sendText(
  response: import("node:http").ServerResponse,
  statusCode: number,
  body: string,
): void {
  response.writeHead(statusCode, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
  });

  response.end(body);
}

export function createMetricsServer(metrics: WorkerMetrics): Server {
  return createServer(async (request, response) => {
    if (request.method !== "GET") {
      response.setHeader("allow", "GET");
      sendText(response, 405, "Method not allowed");
      return;
    }

    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;

    if (pathname === "/health") {
      sendText(response, 200, "ok");
      return;
    }

    if (pathname === "/ready") {
      if (!metrics.isReady()) {
        sendText(response, 503, "not ready");
        return;
      }

      sendText(response, 200, "ready");
      return;
    }

    if (pathname === "/metrics") {
      try {
        const body = await metrics.render();

        response.writeHead(200, {
          "content-type": prometheusContentType,
          "cache-control": "no-store",
        });

        response.end(body);
      } catch {
        sendText(response, 500, "Metrics collection failed");
      }

      return;
    }

    sendText(response, 404, "Not found");
  });
}

export function listenMetricsServer(
  server: Server,
  host: string,
  port: number,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error) => {
      server.off("listening", onListening);
      reject(error);
    };

    const onListening = () => {
      server.off("error", onError);
      resolve();
    };

    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });
}

export function closeMetricsServer(server: Server): Promise<void> {
  if (!server.listening) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}
