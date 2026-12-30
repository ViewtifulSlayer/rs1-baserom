#!/usr/bin/env node
/**
 * Load and validate data/references/rs1-audio-tracks.json.
 *
 * The sidecar is the tracked editorial source for $0B00-$0B2C sequence
 * titles and soundtrack album ordering. It is validated against the fixed
 * 45-entry sequence range and the debug-menu display limits before the
 * generator embeds it in the debug-en module.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../src/lib/io.mjs';

export const AUDIO_TRACKS_PATH = join(ROOT, 'data', 'references', 'rs1-audio-tracks.json');
export const AUDIO_TRACK_COUNT = 45;
export const AUDIO_TRACK_LAST_LOW = AUDIO_TRACK_COUNT - 1;
export const AUDIO_TRACK_MAX_TITLE_LENGTH = 26;
export const AUDIO_TRACK_MAX_TITLE_LINES = 2;
export const AUDIO_ALBUM_TRACK_MIN = 1;
export const AUDIO_ALBUM_TRACK_MAX = 38;

function hex2(value) {
  return value.toString(16).toUpperCase().padStart(2, '0');
}

export function validateAudioTrackMetadata(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Audio track metadata must be a JSON object.');
  }
  if (payload.schemaVersion !== 1) {
    throw new Error(`Unsupported audio track metadata schemaVersion: ${payload.schemaVersion}`);
  }
  if (!payload.tracks || typeof payload.tracks !== 'object' || Array.isArray(payload.tracks)) {
    throw new Error('Audio track metadata needs a tracks object.');
  }
  if (!Array.isArray(payload.albumOrder)) {
    throw new Error('Audio track metadata needs an albumOrder array.');
  }

  const expectedKeys = [];
  for (let low = 0; low <= AUDIO_TRACK_LAST_LOW; low += 1) expectedKeys.push(hex2(low));
  const keys = Object.keys(payload.tracks);
  if (keys.length !== AUDIO_TRACK_COUNT) {
    throw new Error(`Audio track metadata has ${keys.length} tracks, expected ${AUDIO_TRACK_COUNT}.`);
  }
  for (const key of expectedKeys) {
    if (!Object.prototype.hasOwnProperty.call(payload.tracks, key)) {
      throw new Error(`Audio track metadata is missing track $${key}.`);
    }
  }
  for (const key of keys) {
    if (!/^[0-9A-F]{2}$/.test(key) || Number.parseInt(key, 16) > AUDIO_TRACK_LAST_LOW) {
      throw new Error(`Audio track metadata has unexpected track key ${JSON.stringify(key)}.`);
    }
  }

  const numbersSeen = new Set();
  let unnumbered = 0;
  for (const key of expectedKeys) {
    const track = payload.tracks[key];
    if (!track || typeof track !== 'object' || Array.isArray(track)) {
      throw new Error(`Audio track $${key} must be an object.`);
    }
    if (track.albumTrack !== null) {
      if (
        !Number.isInteger(track.albumTrack) ||
        track.albumTrack < AUDIO_ALBUM_TRACK_MIN ||
        track.albumTrack > AUDIO_ALBUM_TRACK_MAX
      ) {
        throw new Error(
          `Audio track $${key} albumTrack must be null or ${AUDIO_ALBUM_TRACK_MIN}-${AUDIO_ALBUM_TRACK_MAX}: ${track.albumTrack}`
        );
      }
      numbersSeen.add(track.albumTrack);
    } else {
      unnumbered += 1;
    }
    if (
      !Array.isArray(track.titleLines) ||
      track.titleLines.length < 1 ||
      track.titleLines.length > AUDIO_TRACK_MAX_TITLE_LINES
    ) {
      throw new Error(`Audio track $${key} needs 1-${AUDIO_TRACK_MAX_TITLE_LINES} title lines.`);
    }
    track.titleLines.forEach((line, index) => {
      if (typeof line !== 'string' || line.length === 0) {
        throw new Error(`Audio track $${key} title line ${index + 1} must be a non-empty string.`);
      }
      if (line !== line.trim()) {
        throw new Error(`Audio track $${key} title line ${index + 1} has leading/trailing whitespace.`);
      }
      if (/[\u0000-\u001f\u007f]/.test(line)) {
        throw new Error(`Audio track $${key} title line ${index + 1} contains a control character.`);
      }
      if (line.length > AUDIO_TRACK_MAX_TITLE_LENGTH) {
        throw new Error(
          `Audio track $${key} title line ${index + 1} is ${line.length} characters (max ${AUDIO_TRACK_MAX_TITLE_LENGTH}): ${JSON.stringify(line)}`
        );
      }
    });
  }
  for (let number = AUDIO_ALBUM_TRACK_MIN; number <= AUDIO_ALBUM_TRACK_MAX; number += 1) {
    if (!numbersSeen.has(number)) {
      throw new Error(`Audio track metadata is missing album track number ${number}.`);
    }
  }

  if (payload.albumOrder.length !== AUDIO_TRACK_COUNT) {
    throw new Error(
      `Audio track metadata albumOrder has ${payload.albumOrder.length} entries, expected ${AUDIO_TRACK_COUNT}.`
    );
  }
  const ordered = new Set();
  let lastAlbumTrack = 0;
  let sawUnnumbered = false;
  for (const key of payload.albumOrder) {
    if (typeof key !== 'string' || !/^[0-9A-F]{2}$/.test(key) || !Object.prototype.hasOwnProperty.call(payload.tracks, key)) {
      throw new Error(`Audio track metadata albumOrder has invalid track key ${JSON.stringify(key)}.`);
    }
    if (ordered.has(key)) {
      throw new Error(`Audio track metadata albumOrder repeats track $${key}.`);
    }
    ordered.add(key);
    const { albumTrack } = payload.tracks[key];
    if (albumTrack === null) {
      sawUnnumbered = true;
      continue;
    }
    if (sawUnnumbered) {
      throw new Error(`Audio track metadata albumOrder places numbered track $${key} after unnumbered entries.`);
    }
    if (albumTrack < lastAlbumTrack) {
      throw new Error(
        `Audio track metadata albumOrder is not sorted by albumTrack at $${key}: ${albumTrack} < ${lastAlbumTrack}.`
      );
    }
    lastAlbumTrack = albumTrack;
  }
  for (const key of expectedKeys) {
    if (!ordered.has(key)) {
      throw new Error(`Audio track metadata albumOrder is missing track $${key}.`);
    }
  }

  return {
    tracks: AUDIO_TRACK_COUNT,
    albumTracks: numbersSeen.size,
    unnumbered
  };
}

export function loadAudioTrackMetadata(path = AUDIO_TRACKS_PATH) {
  if (!existsSync(path)) {
    throw new Error(`Missing audio track metadata sidecar: ${path}`);
  }
  let payload;
  try {
    payload = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`Invalid audio track metadata JSON in ${path}: ${error.message}`);
  }
  validateAudioTrackMetadata(payload);
  return payload;
}
