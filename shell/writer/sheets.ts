import { newPost, slug } from "./files.ts";
import { projectPath } from "./paths.ts";
import { dirty, type Buffer, type Project } from "./project.ts";
import { formatKeys, help } from "./layout.ts";
import { formats, type Format } from "./format.ts";
import { outline } from "./preview.ts";
import { currentScheme, names, sample, schemes, type Scheme } from "../syntax.ts";

export function sheets(dialog: HTMLDialogElement, focus: () => void) {
  function close() {
    dialog.close();
    dialog.replaceChildren();
    focus();
  }

  // Only the fixed UI markup is passed as HTML. File names, headings and
  // user-entered text always go through DOM text or form value properties.
  function show(title: string, html: string) {
    dialog.innerHTML = `
      <div class="sheet-title"><h2 id="writer-title"></h2><button type="button">[ close ]</button></div>
      ${html}`;
    dialog.querySelector("h2")!.textContent = title;
    dialog.querySelector("button")!.onclick = close;
    dialog.oncancel = event => { event.preventDefault(); close(); };
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>("[autofocus]")?.focus();
  }

  function form(title: string, fields: string, action: string, submit: (data: FormData) => void) {
    show(title, `<form>${fields}<p role="alert"></p><button class="primary">[ ${action} ]</button></form>`);
    const element = dialog.querySelector("form")!;
    element.onsubmit = event => {
      event.preventDefault();
      try {
        submit(new FormData(element));
        if (dialog.open) close();
      } catch (error) {
        element.querySelector("p")!.textContent = (error as Error).message;
      }
    };
    return element;
  }
  return {
    help: () => show("writer / key reference", help),
    confirm(next: () => void, save: () => void, multi: boolean) {
      show("Unsaved changes", `<p>${multi ? "Download all buffers as writer.zip before quitting?" : "Download your edits before closing this buffer?"}</p>
        <div class="choices"><button autofocus>[ save first ]</button><button>[ discard ]</button><button>[ cancel ]</button></div>`);
      const [write, discard, cancel] = dialog.querySelectorAll<HTMLButtonElement>(".choices button");
      write.onclick = () => { close(); save(); };
      discard.onclick = () => { close(); next(); };
      cancel.onclick = close;
    },
    rename(name: string, apply: (name: string) => void) {
      const input = form("Download name", '<label>Filename<input name="name" required autofocus></label>', "rename",
        data => apply(projectPath(String(data.get("name"))))).querySelector("input")!;
      input.value = name;
      input.select();
    },
    create(open: (name: string) => void) {
      form("Open or create buffer", '<label>Project path<input name="name" placeholder="blog/post.mdx" required autofocus></label>',
        "open", data => open(projectPath(String(data.get("name")))));
    },
    buffers(project: Project, select: (buffer: Buffer) => void) {
      show("Buffers", '<div class="outline"></div>');
      project.buffers.forEach((buffer, i) => {
        const button = document.createElement("button");
        button.textContent = (project.current === buffer ? "> " : "  ") + (i + 1) +
          "  " + buffer.file.name + (dirty(buffer) ? " [+]" : "");
        button.onclick = () => { close(); select(buffer); };
        dialog.querySelector(".outline")!.append(button);
      });
    },
    destination(kind: "link" | "image", apply: (url: string) => void) {
      form(kind === "link" ? "Insert link" : "Image reference",
        '<label>URL or path<input name="url" required autofocus placeholder="https://"></label>',
        "insert", data => {
          const url = String(data.get("url")).trim();
          if (!url || /^(?!https?:|mailto:)[a-z][\w+.-]*:/i.test(url)) throw new Error("Use a web address or path.");
          apply(url.replace(/[\s()<>]/g, c => "%" + c.charCodeAt(0).toString(16)));
        });
    },
    language(apply: (language: string) => void) {
      const input = form("Code block", `
        <label>Language<input name="language" value="rust" list="writer-languages" autofocus></label>
        <datalist id="writer-languages">
          ${["rust", "c", "cpp", "typescript", "tsx", "javascript", "jsx", "python", "json", "yaml", "bash", "go", "sql", "diff", "toml", "docker", "markdown"].map(lang => `<option>${lang}</option>`).join("")}
        </datalist>`, "insert", data => {
          const lang = String(data.get("language")).trim();
          if (!/^[\w+.-]*$/.test(lang)) throw new Error("Use one language name or leave it blank.");
          apply(lang);
        }).querySelector("input")!;
      input.select();
    },
    post(create: (name: string, text: string) => void) {
      const formEl = form("New blog post", `
        <label>Title<input name="title" required autofocus></label>
        <label>Description<input name="description"></label>
        <label>Date<input type="date" name="date" required></label>
        <label>Filename<input name="name" placeholder="untitled.md"></label>
        <div class="hint">Starts with draft: true</div>`, "create draft", data => {
        const title = String(data.get("title")).trim();
        if (!title) throw new Error("Enter a title.");
        const name = projectPath(String(data.get("name")) || slug(title));
        create(name, newPost(title, String(data.get("date")), String(data.get("description"))));
      });
      const [title, , date, name] = formEl.querySelectorAll("input");
      const now = new Date();
      date.value = new Date(+now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      title.oninput = () => { name.placeholder = slug(title.value) + ".md"; };
    },
    menu(command: (name: string, arg?: string) => void) {
      show("writer", `<div class="palette">
        <button data-action="post">New post</button><button data-action="new">New buffer</button>
        <button data-action="buffers">Buffers</button><button data-action="example">MDX example</button>
        <button data-action="export">Export ZIP</button><button data-action="rename">Rename</button>
        <button data-action="open">Open</button><button data-action="save">Save</button>
        <button data-action="format">Format</button><button data-action="outline">Outline</button>
        <button data-action="undo">Undo</button><button data-action="redo">Redo</button>
        <button data-action="bdelete">Close buffer</button><button data-action="bnext">Next buffer</button>
        <button data-action="example" data-arg="ascii">ASCII example</button><button data-action="example" data-arg="3d">3D example</button>
        <button data-action="colorscheme">Syntax colors</button>
        <button data-action="help">Key reference</button><button data-action="quit">Quit</button>
      </div>`);
      for (const button of dialog.querySelectorAll<HTMLButtonElement>("[data-action]")) {
        button.onclick = () => { close(); command(button.dataset.action!, button.dataset.arg); };
      }
    },
    colorscheme(select: (name: Scheme) => void) {
      show("Syntax colors", '<div class="schemes"></div><p class="hint">j/k move · Enter apply · Esc cancel</p>');
      const list = dialog.querySelector<HTMLElement>(".schemes")!;
      const selected = currentScheme();
      const choices = names.map((name, index) => {
        const button = document.createElement("button");
        button.dataset.scheme = name;
        button.setAttribute("aria-pressed", String(name === selected));
        const label = document.createElement("span");
        label.textContent = (name === selected ? "[x] " : "[ ] ") + name;
        const swatches = document.createElement("span");
        swatches.className = "swatches";
        swatches.setAttribute("aria-hidden", "true");
        for (const color of Object.values(schemes[name])) {
          const chip = document.createElement("span");
          chip.style.backgroundColor = color;
          swatches.append(chip);
        }
        button.append(label, swatches, sample(name));
        button.onclick = () => { close(); select(name); };
        button.onkeydown = event => {
          const step = ({ j: 1, k: -1, ArrowDown: 1, ArrowUp: -1 } as Record<string, number>)[event.key];
          if (!step) return;
          event.preventDefault();
          choices[(index + step + names.length) % names.length].focus();
        };
        list.append(button);
        return button;
      });
      choices[names.indexOf(selected)].focus();
    },
    format(apply: (kind: Format) => void) {
      show("Insert / format", '<div class="palette">' + formatKeys(Object.keys(formats) as Format[]) + '</div>');
      for (const button of dialog.querySelectorAll<HTMLButtonElement>("[data-format]")) {
        button.onclick = () => { close(); apply(button.dataset.format as Format); };
      }
    },
    outline(text: string, jump: (line: number) => void) {
      const headings = outline(text);
      show("Outline", headings.length ? '<div class="outline"></div>' : "<p>Add Markdown headings to jump between sections.</p>");
      for (const { label, level, line } of headings) {
        const button = document.createElement("button");
        button.textContent = String(line).padStart(3) + "  " + "  ".repeat(level - 1) + label;
        button.onclick = () => { close(); jump(line); };
        dialog.querySelector(".outline")!.append(button);
      }
    },
  };
}
