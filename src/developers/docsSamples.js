/**
 * The integration samples on the Docs tab, one per language per task. Kept
 * apart from the page so they read as the files a developer would copy.
 *
 * `{{ORIGIN}}` is replaced with the API's address when shown.
 */

export const LANGS = [
  ["go", "Go"],
  ["rust", "Rust"],
  ["zig", "Zig"],
];

export const PULL = {
  go: `// go 1.22+, standard library only.
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"time"
)

const base = "{{ORIGIN}}/api/v1/integrations"

type Event struct {
	Seq     string          \`json:"seq"\`
	EventID string          \`json:"eventId"\`
	Event   string          \`json:"event"\`
	Data    json.RawMessage \`json:"data"\`
}

type Feed struct {
	Data struct {
		Events []Event \`json:"events"\`
		Next   string  \`json:"next"\`
		More   bool    \`json:"more"\`
	} \`json:"data"\`
}

func call(method, url string, body any, out any) error {
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			return err
		}
	}
	req, err := http.NewRequest(method, url, &buf)
	if err != nil {
		return err
	}
	req.Header.Set("X-Api-Key", os.Getenv("RAI_API_KEY"))
	req.Header.Set("Content-Type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode >= 300 {
		return fmt.Errorf("%s %s: HTTP %d", method, url, res.StatusCode)
	}
	if out == nil {
		return nil
	}
	return json.NewDecoder(res.Body).Decode(out)
}

func main() {
	after := loadCursor() // persist this: it is how you never miss or repeat an event
	for {
		var feed Feed
		if err := call("GET", base+"/events?limit=100&after="+after, nil, &feed); err != nil {
			fmt.Println(err)
			time.Sleep(30 * time.Second)
			continue
		}
		for _, e := range feed.Data.Events {
			card := openJobCard(e) // your work: returns your job card number
			ack := map[string]string{"eventId": e.EventID, "jobCardNumber": card}
			if err := call("POST", base+"/acknowledgements", ack, nil); err != nil {
				fmt.Println("ack:", err)
			}
		}
		after = feed.Data.Next
		saveCursor(after)
		if !feed.Data.More {
			time.Sleep(30 * time.Second)
		}
	}
}

func loadCursor() string       { return "0" }
func saveCursor(string)        {}
func openJobCard(Event) string { return "JC-2026-0001" }
`,
  rust: `// Cargo.toml:
//   reqwest = { version = "0.12", features = ["json"] }
//   serde = { version = "1", features = ["derive"] }
//   serde_json = "1"
//   tokio = { version = "1", features = ["full"] }
use serde::Deserialize;
use serde_json::json;
use std::time::Duration;

const BASE: &str = "{{ORIGIN}}/api/v1/integrations";

#[derive(Deserialize)]
struct Envelope<T> { data: T }

#[derive(Deserialize)]
struct Feed { events: Vec<Event>, next: String, more: bool }

#[derive(Deserialize)]
struct Event {
    seq: String,
    #[serde(rename = "eventId")]
    event_id: String,
    event: String,
    data: serde_json::Value,
}

#[tokio::main]
async fn main() -> Result<(), reqwest::Error> {
    let key = std::env::var("RAI_API_KEY").expect("RAI_API_KEY");
    let client = reqwest::Client::new();
    let mut after = load_cursor(); // persist it: never miss or repeat an event

    loop {
        let feed = client
            .get(format!("{BASE}/events"))
            .query(&[("after", after.as_str()), ("limit", "100")])
            .header("X-Api-Key", &key)
            .send().await?
            .error_for_status()?
            .json::<Envelope<Feed>>().await?
            .data;

        for e in &feed.events {
            let card = open_job_card(e); // your work: returns your job card number
            client
                .post(format!("{BASE}/acknowledgements"))
                .header("X-Api-Key", &key)
                .json(&json!({ "eventId": e.event_id, "jobCardNumber": card }))
                .send().await?
                .error_for_status()?;
        }
        after = feed.next;
        save_cursor(&after);
        if !feed.more {
            tokio::time::sleep(Duration::from_secs(30)).await;
        }
    }
}

fn load_cursor() -> String { "0".into() }
fn save_cursor(_: &str) {}
fn open_job_card(_: &Event) -> String { "JC-2026-0001".into() }
`,
  zig: `// Zig 0.14, standard library only.
const std = @import("std");

const base = "{{ORIGIN}}/api/v1/integrations";

const Event = struct {
    seq: []const u8,
    eventId: []const u8,
    event: []const u8,
    data: std.json.Value,
};
const Feed = struct { data: struct { events: []Event, next: []const u8, more: bool } };

pub fn main() !void {
    var gpa = std.heap.GeneralPurposeAllocator(.{}){};
    defer _ = gpa.deinit();
    const alloc = gpa.allocator();

    const key = try std.process.getEnvVarOwned(alloc, "RAI_API_KEY");
    defer alloc.free(key);
    var client = std.http.Client{ .allocator = alloc };
    defer client.deinit();

    var after = try alloc.dupe(u8, "0"); // persist it: never miss or repeat an event
    defer alloc.free(after);

    while (true) {
        const url = try std.fmt.allocPrint(alloc, base ++ "/events?limit=100&after={s}", .{after});
        defer alloc.free(url);

        var body = std.ArrayList(u8).init(alloc);
        defer body.deinit();
        const res = try client.fetch(.{
            .location = .{ .url = url },
            .extra_headers = &.{.{ .name = "X-Api-Key", .value = key }},
            .response_storage = .{ .dynamic = &body },
        });
        if (res.status != .ok) return error.FeedFailed;

        const feed = try std.json.parseFromSlice(Feed, alloc, body.items, .{ .ignore_unknown_fields = true });
        defer feed.deinit();

        for (feed.value.data.events) |e| {
            const card = "JC-2026-0001"; // your work: open a job card for e
            const ack = try std.json.stringifyAlloc(alloc, .{ .eventId = e.eventId, .jobCardNumber = card }, .{});
            defer alloc.free(ack);
            const r = try client.fetch(.{
                .location = .{ .url = base ++ "/acknowledgements" },
                .method = .POST,
                .payload = ack,
                .headers = .{ .content_type = .{ .override = "application/json" } },
                .extra_headers = &.{.{ .name = "X-Api-Key", .value = key }},
            });
            if (r.status != .ok) std.log.warn("ack {s}: {}", .{ e.eventId, r.status });
        }

        alloc.free(after);
        after = try alloc.dupe(u8, feed.value.data.next);
        if (!feed.value.data.more) std.time.sleep(30 * std.time.ns_per_s);
    }
}
`,
};

export const VERIFY = {
  go: `// Verify X-Signature on the exact bytes you received, before parsing them.
package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"
)

func verify(secret, body []byte, header string) bool {
	got, err := hex.DecodeString(strings.TrimPrefix(header, "sha256="))
	if err != nil {
		return false
	}
	mac := hmac.New(sha256.New, secret)
	mac.Write(body)
	return hmac.Equal(got, mac.Sum(nil)) // constant time
}

func main() {
	secret := []byte(os.Getenv("RAI_HOOK_SECRET")) // whsec_…
	http.HandleFunc("/hooks/rai", func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
		if err != nil || !verify(secret, body, r.Header.Get("X-Signature")) {
			http.Error(w, "bad signature", http.StatusUnauthorized)
			return
		}
		var event map[string]any
		_ = json.Unmarshal(body, &event)
		// Answer 2xx fast; do the work after. X-Event-Id repeats on a retry: dedupe on it.
		w.WriteHeader(http.StatusNoContent)
		go handle(r.Header.Get("X-Event-Id"), event)
	})
	http.ListenAndServe(":8080", nil)
}

func handle(id string, event map[string]any) {}
`,
  rust: `// Cargo.toml:
//   axum = "0.7"
//   hmac = "0.12"
//   sha2 = "0.10"
//   hex = "0.4"
//   serde_json = "1"
//   tokio = { version = "1", features = ["full"] }
use axum::{body::Bytes, http::{HeaderMap, StatusCode}, routing::post, Router};
use hmac::{Hmac, Mac};
use sha2::Sha256;

fn verify(secret: &[u8], body: &[u8], header: &str) -> bool {
    let Some(hex_sig) = header.strip_prefix("sha256=") else { return false };
    let Ok(sig) = hex::decode(hex_sig) else { return false };
    let mut mac = Hmac::<Sha256>::new_from_slice(secret).expect("any key length");
    mac.update(body);
    mac.verify_slice(&sig).is_ok() // constant time
}

async fn hook(headers: HeaderMap, body: Bytes) -> StatusCode {
    let secret = std::env::var("RAI_HOOK_SECRET").unwrap_or_default(); // whsec_…
    let sig = headers.get("x-signature").and_then(|v| v.to_str().ok()).unwrap_or("");
    if !verify(secret.as_bytes(), &body, sig) {
        return StatusCode::UNAUTHORIZED;
    }
    let event: serde_json::Value = serde_json::from_slice(&body).unwrap_or_default();
    // Answer 2xx fast; do the work after. x-event-id repeats on a retry: dedupe on it.
    tokio::spawn(async move { handle(event).await });
    StatusCode::NO_CONTENT
}

async fn handle(_event: serde_json::Value) {}

#[tokio::main]
async fn main() {
    let app = Router::new().route("/hooks/rai", post(hook));
    let listener = tokio::net::TcpListener::bind("0.0.0.0:8080").await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
`,
  zig: `// Zig 0.14. Call verify() from your HTTP server with the raw body and the
// X-Signature header, before parsing the body.
const std = @import("std");
const HmacSha256 = std.crypto.auth.hmac.sha2.HmacSha256;

pub fn verify(secret: []const u8, body: []const u8, header: []const u8) bool {
    const prefix = "sha256=";
    if (!std.mem.startsWith(u8, header, prefix)) return false;
    const given = header[prefix.len..];
    if (given.len != HmacSha256.mac_length * 2) return false;

    var mac: [HmacSha256.mac_length]u8 = undefined;
    HmacSha256.create(&mac, body, secret);
    const expected = std.fmt.bytesToHex(mac, .lower);
    return std.crypto.timing_safe.eql([expected.len]u8, expected, given[0..expected.len].*);
}

test "verify" {
    const secret = "whsec_test";
    const body = "{\\"event\\":\\"event.ping\\"}";
    var mac: [HmacSha256.mac_length]u8 = undefined;
    HmacSha256.create(&mac, body, secret);
    const hex = std.fmt.bytesToHex(mac, .lower);
    var buf: [7 + hex.len]u8 = undefined;
    const header = try std.fmt.bufPrint(&buf, "sha256={s}", .{&hex});
    try std.testing.expect(verify(secret, body, header));
    try std.testing.expect(!verify(secret, "tampered", header));
}
`,
};

export const CURL = `# Who am I, and what may this key read?
curl -H "X-Api-Key: $RAI_API_KEY" {{ORIGIN}}/api/v1/integrations/me

# Events after a cursor (start at 0; keep the "next" you get back)
curl -H "X-Api-Key: $RAI_API_KEY" "{{ORIGIN}}/api/v1/integrations/events?after=0&limit=100"

# Acknowledge an event and name the job card you opened for it
curl -X POST -H "X-Api-Key: $RAI_API_KEY" -H "Content-Type: application/json" \\
  -d '{"eventId":"<eventId>","jobCardNumber":"JC-2026-0412"}' \\
  {{ORIGIN}}/api/v1/integrations/acknowledgements`;

export const SAMPLE_EVENT = `{
  "version": 1,
  "eventId": "6f1c2e0a-…",
  "event": "event.probe.accepted",
  "occurredAt": "2026-12-17T09:00:00.000Z",
  "organisation": { "id": "…", "code": "KASULU", "name": "Kasulu" },
  "ticket": {
    "number": "RT-2026-00123", "jobId": "…", "stage": "forwarded",
    "faultCategories": ["fuel_probe"], "suspectedFault": "Probe reads zero",
    "flaggedAt": "…", "flaggedBy": { "id": "…", "name": "…" }
  },
  "vehicle": {
    "id": "…", "plate": "KDA 001A", "name": "MTR-14", "type": "TRACTOR",
    "trackerUnitId": "…", "tankCapacityLitres": 300,
    "machine": { "id": "m1", "reference": "MTR-14", "name": "Tractor 14" }
  },
  "sensor": {
    "sensors": [{ "name": "Fuel", "type": "fuel level", "parameter": "io_270" }],
    "lastFuelLevelAt": "…", "fault": null, "openFaults": []
  },
  "technician": { "id": "…", "name": "…", "email": "…", "phone": "…", "acceptedAt": "…" }
}`;
