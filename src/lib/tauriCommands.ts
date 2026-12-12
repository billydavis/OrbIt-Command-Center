import { invoke } from "@tauri-apps/api/core";
import type {
  BulkScreenSlotInput,
  ButtonPressed,
  Capabilities,
  ClockFaceUploaded,
  CountdownAction,
  DiscoveredDevice,
  Feed,
  ClaudeUsageStatus,
  FeedServerStatus,
  OrbButton,
  LibraryPicture,
  OrbPictures,
  PictureCrop,
  PictureStored,
  PressLength,
  Profile,
  SavedClockFace,
  SavedDrawing,
  ScreenSlot,
  ScreenSlotInput,
  SystemInfo,
} from "./types";

// Typed wrappers around invoke() — one per src-tauri/src/commands.rs command.
// Errors reject with the serialized OrbitError shape (see types.ts);
// callers should run them through describeOrbitError() for display.

export function connectDevice(host: string): Promise<ScreenSlot[]> {
  return invoke("connect_device", { host });
}

export function disconnectDevice(): Promise<void> {
  return invoke("disconnect_device");
}

/** Scans the LAN over mDNS for ~3s and resolves with every OrbIt device found. */
export function discoverDevices(): Promise<DiscoveredDevice[]> {
  return invoke("discover_devices");
}

/** Resolves with null on firmware from before controls were build-time options. */
export function getCapabilities(): Promise<Capabilities | null> {
  return invoke("get_capabilities");
}

export function getScreens(): Promise<ScreenSlot[]> {
  return invoke("get_screens");
}

/** Resolves with null on firmware without GET /api/v1/system. */
export function getSystem(): Promise<SystemInfo | null> {
  return invoke("get_system");
}

export function getScreen(n: number): Promise<ScreenSlot> {
  return invoke("get_screen", { n });
}

export function applyLayout(slots: BulkScreenSlotInput[]): Promise<ScreenSlot[]> {
  return invoke("apply_layout", { slots });
}

export function applyScreen(n: number, slot: ScreenSlotInput): Promise<ScreenSlot> {
  return invoke("apply_screen", { n, slot });
}

export function refreshTicker(n: number): Promise<ScreenSlot> {
  return invoke("refresh_ticker", { n });
}

export function countdownAction(n: number, action: CountdownAction): Promise<ScreenSlot> {
  return invoke("countdown_action", { n, action });
}

/** Presses one of the orb's own buttons; resolves with the widget now showing. */
export function pressButton(button: OrbButton, press: PressLength): Promise<ButtonPressed> {
  return invoke("press_button", { button, press });
}

export function listProfiles(): Promise<Profile[]> {
  return invoke("list_profiles");
}

export function saveProfile(name: string, slots: BulkScreenSlotInput[]): Promise<Profile> {
  return invoke("save_profile", { name, slots });
}

/** Replaces what a saved profile holds; its name and place in the list stay. */
export function updateProfile(id: string, slots: BulkScreenSlotInput[]): Promise<Profile> {
  return invoke("update_profile", { id, slots });
}

export function deleteProfile(id: string): Promise<void> {
  return invoke("delete_profile", { id });
}

/** Sends a clock face file to screen `n`, exactly as given (see lib/clockFaceRenderer.ts). */
export function uploadClockFace(n: number, file: string): Promise<ClockFaceUploaded> {
  return invoke("upload_clock_face", { n, file });
}

// Picture library commands reject with a plain message to show as it is.

export function listPictures(): Promise<LibraryPicture[]> {
  return invoke("list_pictures");
}

/**
 * Adds a picture file (JPEG, PNG, GIF, WebP or BMP) to the library, made
 * into the 240x240 file the orb takes. The bytes go raw, not as JSON; the
 * name goes in a header, which carries ASCII only, hence the encoding.
 */
export function importPicture(name: string, file: ArrayBuffer): Promise<LibraryPicture> {
  return invoke("import_picture", file, { headers: { "x-picture-name": encodeURIComponent(name) } });
}

export function renamePicture(hash: string, name: string): Promise<LibraryPicture> {
  return invoke("rename_picture", { hash, name });
}

/** Takes a picture out of the library; the orb keeps its copy. */
export function deletePicture(hash: string): Promise<void> {
  return invoke("delete_picture", { hash });
}

/** A library picture's file, as the orb takes it. */
export function readPicture(hash: string): Promise<ArrayBuffer> {
  return invoke("read_picture", { hash });
}

/** Where the app keeps its data (pictures, profiles, clock faces). */
export function dataFolder(): Promise<string> {
  return invoke("data_folder");
}

/** Opens the app's data folder in the file manager. */
export function openDataFolder(): Promise<void> {
  return invoke("open_data_folder");
}

/** The file a library picture was made from, as it was added. */
export function readPictureOriginal(hash: string): Promise<ArrayBuffer> {
  return invoke("read_picture_original", { hash });
}

/**
 * Makes a library picture again with another crop. It comes back with a new
 * hash (unless the crop made the same file), which has already replaced the
 * old one in the library and in saved profiles.
 */
export function recropPicture(hash: string, crop: PictureCrop): Promise<LibraryPicture> {
  return invoke("recrop_picture", { hash, crop });
}

/** Sends a library picture to the orb. Slow, and the orb answers nothing else meanwhile. */
export function uploadPicture(hash: string): Promise<PictureStored> {
  return invoke("upload_picture", { hash });
}

/**
 * What the orb's picture store holds, and the room left in it. Under a
 * second on current firmware; early builds could take over 5 s and restart
 * the board (its watchdog).
 */
export function listOrbPictures(): Promise<OrbPictures> {
  return invoke("list_orb_pictures");
}

/** Removes a picture from the orb; rejects with a 409 while a screen lists it. */
export function deleteOrbPicture(hash: string): Promise<void> {
  return invoke("delete_orb_picture", { hash });
}

export function listClockFaces(): Promise<SavedClockFace[]> {
  return invoke("list_clock_faces");
}

export function saveClockFace(name: string, recipe: unknown): Promise<SavedClockFace> {
  return invoke("save_clock_face", { name, recipe });
}

export function updateClockFace(id: string, name: string, recipe: unknown): Promise<SavedClockFace> {
  return invoke("update_clock_face", { id, name, recipe });
}

export function deleteClockFace(id: string): Promise<void> {
  return invoke("delete_clock_face", { id });
}

export function listDrawings(): Promise<SavedDrawing[]> {
  return invoke("list_drawings");
}

export function saveDrawing(name: string, drawing: unknown): Promise<SavedDrawing> {
  return invoke("save_drawing", { name, drawing });
}

export function updateDrawing(id: string, name: string, drawing: unknown): Promise<SavedDrawing> {
  return invoke("update_drawing", { id, name, drawing });
}

export function deleteDrawing(id: string): Promise<void> {
  return invoke("delete_drawing", { id });
}

export function listFeeds(): Promise<Feed[]> {
  return invoke("list_feeds");
}

/** External feeds only; rejects with a plain message string. */
export function deleteFeed(id: string): Promise<void> {
  return invoke("delete_feed", { id });
}

export function feedServerStatus(): Promise<FeedServerStatus> {
  return invoke("feed_server_status");
}

export function gpuMonitoringAvailable(): Promise<boolean> {
  return invoke("gpu_monitoring_available");
}

/** Shows and focuses the full window, putting the tray flyout away. */
export function showMainWindow(): Promise<void> {
  return invoke("show_main_window");
}

export function hideFlyout(): Promise<void> {
  return invoke("hide_flyout");
}

/** Windows only (a no-op elsewhere): taskbar button, or tray icon alone. */
export function setShowInTaskbar(show: boolean): Promise<void> {
  return invoke("set_show_in_taskbar", { show });
}

/** Turns the app's own Claude usage checks on or off. */
export function setClaudeUsageCheck(enabled: boolean): Promise<void> {
  return invoke("set_claude_usage_check", { enabled });
}

/** Checks Claude usage right away; the result comes as a status event. */
export function checkClaudeUsageNow(): Promise<void> {
  return invoke("check_claude_usage_now");
}

export function claudeUsageStatus(): Promise<ClaudeUsageStatus> {
  return invoke("claude_usage_status");
}
