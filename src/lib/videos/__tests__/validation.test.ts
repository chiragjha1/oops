import { describe, expect, it } from "vitest";
import {
  convertSrtToVtt,
  formatDuration,
  sanitizeTags,
  slugify,
  validateVideoFileBasics,
  verifyVideoMagicBytes,
} from "../validation";

describe("Video validation & helpers", () => {
  it("validates mime types and max file size", () => {
    expect(
      validateVideoFileBasics({
        mimeType: "video/mp4",
        sizeBytes: 10 * 1024 * 1024,
        maxSizeBytes: 250 * 1024 * 1024,
      }).valid
    ).toBe(true);

    expect(
      validateVideoFileBasics({
        mimeType: "text/plain",
        sizeBytes: 1000,
        maxSizeBytes: 250 * 1024 * 1024,
      }).valid
    ).toBe(false);

    expect(
      validateVideoFileBasics({
        mimeType: "video/mp4",
        sizeBytes: 300 * 1024 * 1024,
        maxSizeBytes: 250 * 1024 * 1024,
      }).valid
    ).toBe(false);
  });

  it("verifies MP4 and WebM magic bytes instead of trusting file extensions", async () => {
    const mp4Bytes = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    const mp4Blob = new Blob([mp4Bytes], { type: "video/mp4" });
    expect((await verifyVideoMagicBytes(mp4Blob)).valid).toBe(true);

    const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0, 0, 0]);
    const webmBlob = new Blob([webmBytes], { type: "video/webm" });
    expect((await verifyVideoMagicBytes(webmBlob)).valid).toBe(true);

    const spoofedBlob = new Blob(["not actually a video file"], { type: "video/mp4" });
    expect((await verifyVideoMagicBytes(spoofedBlob)).valid).toBe(false);
  });

  it("converts SRT captions to WebVTT and formats durations over 5 minutes", () => {
    const srt = "1\r\n00:00:01,500 --> 00:00:04,250\r\nTLB lookup";
    const vtt = convertSrtToVtt(srt);
    expect(vtt.startsWith("WEBVTT\n\n")).toBe(true);
    expect(vtt).toContain("00:00:01.500 --> 00:00:04.250");

    expect(formatDuration(345)).toBe("5:45");
    expect(formatDuration(3665)).toBe("1:01:05");
  });

  it("sanitizes tags and slugs cleanly", () => {
    expect(sanitizeTags(" Virtual Memory, TLB, tlb , Paging ")).toEqual([
      "virtual memory",
      "tlb",
      "paging",
    ]);
    expect(slugify("Operating Systems: Fall 2026!")).toBe("operating-systems-fall-2026");
  });
});
