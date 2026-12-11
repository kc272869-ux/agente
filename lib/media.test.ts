import { describe, expect, it } from "vitest";
import { audioTypeFromPath, checkAudio, cleanTranscript } from "./media";

describe("notas de voz", () => {
  it("una nota de voz de Telegram es OGG", () => {
    expect(checkAudio({ file_id: "a", duration: 5 })).toEqual({ ok: true, fileId: "a", mediaType: "audio/ogg", fromFile: false });
  });

  it("un audio usa su tipo; m4a de iPhone se manda como mp4", () => {
    expect(checkAudio(undefined, { file_id: "b", duration: 8, mime_type: "audio/mpeg" })).toMatchObject({ ok: true, mediaType: "audio/mpeg" });
    expect(checkAudio(undefined, { file_id: "c", duration: 8, mime_type: "audio/x-m4a" })).toMatchObject({ ok: true, mediaType: "audio/mp4" });
  });

  it("audio sin tipo: se confirma con la extensión del archivo", () => {
    expect(checkAudio(undefined, { file_id: "d", duration: 8 })).toMatchObject({ ok: true, fromFile: true });
    expect(audioTypeFromPath("music/file_3.m4a", "audio/mpeg")).toBe("audio/mp4");
    expect(audioTypeFromPath("voice/file_1.oga", "audio/mpeg")).toBe("audio/ogg");
    expect(audioTypeFromPath("music/raro.xyz", "audio/mpeg")).toBe("audio/mpeg");
  });

  it("rechaza notas largas, pesadas o de formato desconocido", () => {
    expect(checkAudio({ file_id: "e", duration: 121 })).toEqual({ ok: false, reason: "muy-largo" });
    expect(checkAudio({ file_id: "f", duration: 10, file_size: 25 * 1024 * 1024 })).toEqual({ ok: false, reason: "muy-pesado" });
    expect(checkAudio(undefined, { file_id: "g", duration: 10, mime_type: "audio/amr" })).toEqual({ ok: false, reason: "formato" });
  });

  it("sin audio no hay nada que hacer", () => {
    expect(checkAudio()).toBeNull();
  });

  it("limpia la transcripción", () => {
    expect(cleanTranscript('  "Gasté 150 en tacos"  ')).toBe("Gasté 150 en tacos");
    expect(cleanTranscript("uber\n 89 con la nu")).toBe("uber 89 con la nu");
    expect(cleanTranscript(" . ")).toBe("");
  });
});
