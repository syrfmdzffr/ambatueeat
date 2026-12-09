import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAudioChime, SOUND_KEY, useSoundPref } from "./sound";

interface FakeAudio {
  currentTime: number;
  muted: boolean;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
}

function fakeAudio(play: () => Promise<void> = async () => {}): FakeAudio {
  return { currentTime: 0, muted: false, play: vi.fn(play), pause: vi.fn() };
}

const asAudio = (a: FakeAudio) => a as unknown as HTMLAudioElement;
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe("useSoundPref", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("useSoundPref defaults to on", () => {
    const { result } = renderHook(() => useSoundPref());
    expect(result.current[0]).toBe(true);
  });

  it("turning sound off persists 'off' and updates every hook", () => {
    const a = renderHook(() => useSoundPref());
    const b = renderHook(() => useSoundPref());
    act(() => a.result.current[1](false));
    expect(a.result.current[0]).toBe(false);
    expect(b.result.current[0]).toBe(false);
    expect(localStorage.getItem(SOUND_KEY)).toBe("off");
    act(() => b.result.current[1](true));
    expect(a.result.current[0]).toBe(true);
    expect(localStorage.getItem(SOUND_KEY)).toBe("on");
  });

  it("follows another tab's change", () => {
    const { result } = renderHook(() => useSoundPref());
    act(() => {
      localStorage.setItem(SOUND_KEY, "off");
      window.dispatchEvent(new StorageEvent("storage", { key: SOUND_KEY }));
    });
    expect(result.current[0]).toBe(false);
  });

  it("falls back to memory when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const { result } = renderHook(() => useSoundPref());
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    vi.restoreAllMocks();
    // Once storage works again, a write goes there and the memory value is dropped.
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    expect(localStorage.getItem(SOUND_KEY)).toBe("on");
  });
});

describe("createAudioChime", () => {
  it("createAudioChime makes no audio until used", async () => {
    const audio = fakeAudio();
    const makeAudio = vi.fn(() => asAudio(audio));
    const chime = createAudioChime("/x.mp3", makeAudio);
    expect(makeAudio).not.toHaveBeenCalled();
    await chime.play();
    await chime.play();
    expect(makeAudio).toHaveBeenCalledTimes(1);
    expect(makeAudio).toHaveBeenCalledWith("/x.mp3");
  });

  it("play rewinds and plays", async () => {
    const audio = fakeAudio();
    const chime = createAudioChime(undefined, () => asAudio(audio));
    chime.prime();
    await flush();
    audio.play.mockClear();
    audio.currentTime = 3;
    await chime.play();
    expect(audio.currentTime).toBe(0);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it("play rejections reach the caller; prime never throws", async () => {
    const blocked = new DOMException("", "NotAllowedError");
    const audio = fakeAudio(() => Promise.reject(blocked));
    const chime = createAudioChime(undefined, () => asAudio(audio));
    await expect(chime.play()).rejects.toBe(blocked);

    audio.pause.mockClear();
    expect(() => chime.prime()).not.toThrow();
    expect(audio.muted).toBe(true);
    await flush();
    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(audio.muted).toBe(false);
  });

  it("prime unmutes after a successful muted play, and survives a throwing play", async () => {
    const audio = fakeAudio();
    const chime = createAudioChime(undefined, () => asAudio(audio));
    chime.prime();
    expect(audio.muted).toBe(true);
    expect(audio.play).toHaveBeenCalledTimes(1);
    await flush();
    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(audio.muted).toBe(false);

    const throwing = createAudioChime(undefined, () => {
      throw new Error("no audio");
    });
    expect(() => throwing.prime()).not.toThrow();
    await expect(throwing.play()).rejects.toThrow("no audio");
  });
});
