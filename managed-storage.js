"use strict";

function managedStorageRef(storage, file, folder) {
  if (!file?.path && !file?.url) return null;
  try {
    const ref = file.path ? storage.ref(file.path) : storage.refFromURL(file.url);
    const prefix = folder + "/";
    if (ref.bucket === storage.ref().bucket && ref.fullPath.startsWith(prefix)
      && ref.fullPath.length > prefix.length
      && !ref.fullPath.split("/").some(part => part === "." || part === "..")) return ref;
  } catch (_) {}
  return null;
}
