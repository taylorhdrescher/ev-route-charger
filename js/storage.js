function resolveStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage || null;
  } catch (err) {
    return null;
  }
}

export function storageAvailable(storage) {
  const target = resolveStorage(storage);
  if (!target) return false;

  const key = "__evrc_test__";
  try {
    target.setItem(key, "1");
    target.removeItem(key);
    return true;
  } catch (err) {
    return false;
  }
}

export function readJson(key, fallback = null, storage) {
  const target = resolveStorage(storage);
  if (!target) return fallback;

  try {
    const raw = target.getItem(key);
    if (raw == null) return fallback;
    return JSON.parse(raw);
  } catch (err) {
    return fallback;
  }
}

export function writeJson(key, value, storage) {
  const target = resolveStorage(storage);
  if (!target) return false;

  try {
    const raw = JSON.stringify(value);
    if (raw === undefined) return false;
    target.setItem(key, raw);
    return true;
  } catch (err) {
    return false;
  }
}

export function removeKey(key, storage) {
  const target = resolveStorage(storage);
  if (!target) return false;

  try {
    target.removeItem(key);
    return true;
  } catch (err) {
    return false;
  }
}

export function readText(key, fallback = "", storage) {
  const target = resolveStorage(storage);
  if (!target) return fallback;

  try {
    const raw = target.getItem(key);
    return raw == null ? fallback : raw;
  } catch (err) {
    return fallback;
  }
}

export function writeText(key, value, storage) {
  const target = resolveStorage(storage);
  if (!target) return false;

  try {
    target.setItem(key, String(value));
    return true;
  } catch (err) {
    return false;
  }
}
