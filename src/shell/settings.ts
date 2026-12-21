// The Settings view: custom stylesheets (CSS files applied to every page, reloaded when they change).
import { basename, invoke } from "./app";
import { setStylesheets, stylesheets } from "./editors";
import { icon } from "./icons";

export function renderSettings(): void {
  const list = document.getElementById("stylesheet-list")!;
  list.replaceChildren(
    ...stylesheets.map((file) => {
      const item = document.createElement("li");
      item.title = file;
      item.innerHTML = `<span class="stylesheet-name"></span><span class="stylesheet-path"></span><button class="icon-button" title="Remove">${icon("close")}</button>`;
      item.querySelector(".stylesheet-name")!.textContent = basename(file);
      item.querySelector(".stylesheet-path")!.textContent = file;
      item.querySelector("button")!.addEventListener("click", async () => {
        await setStylesheets(stylesheets.filter((other) => other !== file));
        renderSettings();
      });
      return item;
    }),
  );
  document.getElementById("stylesheet-empty")!.hidden = stylesheets.length > 0;
}

document.getElementById("add-stylesheet")!.addEventListener("click", async () => {
  const files = await invoke<string[]>("open-dialog", "css");
  if (!files.length) { return; }
  await setStylesheets([...stylesheets, ...files.filter((file) => !stylesheets.includes(file))]);
  renderSettings();
});
