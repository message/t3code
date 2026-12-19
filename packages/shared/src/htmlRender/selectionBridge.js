import { listenForSelections } from "./selection.js";

if (window.parent !== window) {
  listenForSelections();
}
