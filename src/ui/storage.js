// localStorage wrapper. Every access is guarded: private windows and blocked storage just mean
// nothing is remembered, never a crash.

import { cleanRecords, cleanSettings } from "../core/save.js";

const PREFIX = "battleflame:";

function read(key) {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

export const loadSettings = () => cleanSettings(read("settings"));
export const saveSettings = (s) => write("settings", cleanSettings(s));
export const loadRecords = () => cleanRecords(read("records"));
export const saveRecords = (r) => write("records", r);
