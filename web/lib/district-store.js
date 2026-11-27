// The visitor's chosen district, remembered in this browser (client-side only).
// Set from the crop-suggestions picker, "Use my location", or the home-page map.

const KEY = "district";
const EVENT = "districtchange";

export function readDistrict() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveDistrict(district) {
  try {
    localStorage.setItem(KEY, district);
  } catch {
    // storage blocked: the choice just isn't remembered
  }
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeDistrict(onChange) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}
