"use strict";
const fs = require("fs");

// ---- Given: the HTTP plumbing. Read it, then leave it alone. ----

class Request {
  constructor(now, method, target, headers) {
    this.now = now; // simulated clock, seconds since the epoch (a number)
    this.method = method; // 'GET', 'POST', ...
    this.target = target; // the request target as sent, query string included
    this.headers = headers; // lower-case header name -> value, surrounding spaces trimmed
  }
}

// Value of a request header (pass the name in lower case), or '' if it is absent.
function header(req, name) {
  const v = req.headers[name];
  return v === undefined ? "" : v;
}

const REASONS = { 200: "OK", 429: "Too Many Requests" };
const out = [];

function statusLine(code) {
  out.push("HTTP/1.1 " + code + " " + REASONS[code] + "\r\n");
}

function addHeader(name, value) {
  out.push(name + ": " + value + "\r\n");
}

function addHeaderInt(name, value) {
  out.push(name + ": " + Math.trunc(value) + "\r\n");
}

function endHead() {
  out.push("Content-Length: 0\r\n\r\n");
}

const LIMIT = 5; // requests allowed per client per window
const WINDOW = 60; // window length in seconds

const counts = new Map(); // client -> { start: window it last spoke in, count: requests counted in it }

const Window = (now) => {
  const startWindow = Math.floor(now / WINDOW) * WINDOW;
  // const endWindow = startWindow + WINDOW;
  return startWindow;
};

const windows = new Map();
/*
  windows = {
    1000: {
      alice : 1
      ram : 3
    }
  }
*/

function handle(req) {
  // console.log(req);
  // TODO 1: the client is the X-API-Key value ('x-api-key' for header()); 'anonymous' if it is missing or empty.
  let client = header(req, "x-api-key");
  client = client === "" ? "anonymous" : client;

  // TODO 2: start of the window containing req.now: Math.floor(now / WINDOW) * WINDOW.
  const windowStart = Window(req.now);
  if (!windows.has(windowStart)) {
    windows.set(windowStart, new Map());
  }

  const currentWindow = windows.get(windowStart);
  // TODO 3: a client seen in an older window starts again from zero.

  const clientBudget = currentWindow.get(client) ?? 0;

  if (clientBudget === 0) {
    // new Client
    currentWindow.set(client, 1);
  }

  // TODO 4: at LIMIT requests -> 429 with Retry-After (seconds to the window end, rounded up), NOT counted.

  if (clientBudget >= LIMIT) {
    statusLine(429);
    addHeader("Retry-After", Math.ceil(windowStart + WINDOW - req.now));
  } else {
    currentWindow.set(client, clientBudget + 1);
    statusLine(200);
  }

  //         Otherwise count the request and answer 200.
  // statusLine(200); // placeholder: lets everything through
  endHead();
}

function directive(line, now) {}

function main() {
  const data = fs.readFileSync(0).toString("utf8");
  let pos = 0;
  let now = 0;
  while (pos < data.length) {
    if (data[pos] === "@") {
      let eol = data.indexOf("\n", pos);
      if (eol < 0) eol = data.length;
      const line = data.slice(pos, eol).trim();
      const parts = line.split(/\s+/);
      if (parts.length === 2 && parts[0] === "@now") {
        now = parseFloat(parts[1]);
      } else {
        directive(line, now);
      }
      pos = eol + 1;
      continue;
    }
    const end = data.indexOf("\r\n\r\n", pos);
    if (end < 0) break; // an unfinished request head gets no reply
    const lines = data.slice(pos, end).split("\r\n");
    pos = end + 4;
    const first = lines[0].split(" ");
    const method = first[0];
    const target = first.length > 1 ? first[1] : "";
    const headers = Object.create(null);
    for (let i = 1; i < lines.length; i++) {
      const colon = lines[i].indexOf(":");
      if (colon <= 0) continue;
      const name = lines[i].slice(0, colon).toLowerCase();
      const value = lines[i].slice(colon + 1).replace(/^[ \t]+|[ \t]+$/g, "");
      headers[name] = name in headers ? headers[name] + ", " + value : value;
    }
    handle(new Request(now, method, target, headers));
  }
  process.stdout.write(out.join(""));
}

main();
