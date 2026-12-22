// Native event editors are chrome documents, not WebExtension content tabs.
const EDITOR = "chrome://calendar/content/calendar-item-iframe.xhtml";
const MEET = /https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}\b/i;

function meetLink(url) {
  const match = /^(https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3})(?:[?#].*)?$/.exec(url);
  return match ? match[1] : null;
}

function withMeet(location, url) {
  if (MEET.test(location)) return location;
  return location.trim() ? `${location} — ${url}` : url;
}

function install(doc) {
  const win = doc.defaultView;
  const field = doc.getElementById("item-location");
  if (!field || !win.calendarItem?.isEvent() || doc.getElementById("gmeet-add")) return;

  const fr = Services.locale.appLocaleAsBCP47.startsWith("fr");
  const button = doc.createElementNS("http://www.w3.org/1999/xhtml", "button");
  button.type = "button";
  button.id = "gmeet-add";
  button.textContent = fr ? "Ajouter Google Meet" : "Add Google Meet";
  button.title = fr ? "Ouvrir Meet dans un onglet et ajouter le lien au lieu"
                    : "Open Meet in a tab and add the link to the location";
  field.after(button);

  let timer;
  function update() {
    button.disabled = !!timer || field.disabled || field.readOnly || MEET.test(field.value);
  }
  function stop() {
    win.clearInterval(timer);
    timer = null;
    update();
  }
  function failed() {
    stop();
    Services.prompt.alert(win, "Google Meet", fr
      ? "Lien non récupéré. Copiez le lien de Meet dans le champ Lieu."
      : "Could not get the link. Copy the Meet link into Location.");
  }
  button.onclick = () => {
    update();
    if (button.disabled) return;
    try {
      const main = Services.wm.getMostRecentWindow("mail:3pane");
      const tabs = main.document.getElementById("tabmail");
      const tab = tabs.openTab("contentTab", {
        url: "https://meet.google.com/new", duplicate: true, linkHandler: null,
        triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}),
      });
      main.focus();
      const deadline = Date.now() + 300000;
      // Watch only this tab. Never inspect page contents or account credentials.
      timer = win.setInterval(() => {
        try {
          if (main.closed || !tabs.tabInfo.includes(tab)) return stop();
          if (Date.now() > deadline) return failed();
          const url = meetLink(tab.browser.currentURI.spec);
          if (!url) return;
          stop();
          if (button.disabled) return;
          field.value = withMeet(field.value, url);
          field.dispatchEvent(new win.Event("input", { bubbles: true }));
          field.dispatchEvent(new win.Event("change", { bubbles: true }));
          update();
          tabs.closeTab(tab);
          win.top.focus();
        } catch (error) {
          failed();
        }
      }, 400);
      update();
    } catch (error) {
      failed();
    }
  };
  const observer = new win.MutationObserver(update);
  observer.observe(field, { attributes: true, attributeFilter: ["disabled", "readonly"] });
  field.addEventListener("input", update);
  update();
  return () => {
    observer.disconnect();
    field.removeEventListener("input", update);
    stop();
    button.remove();
  };
}

var meetEditor = class extends ExtensionCommon.ExtensionAPI {
  getAPI(context) {
    const editors = new Map();
    function observe(doc) {
      if (doc.documentURI !== EDITOR) return;
      const win = doc.defaultView;
      let remove;
      function loaded() {
        win.setTimeout(() => { if (editors.has(doc)) remove = install(doc); }, 0);
      }
      function cleanup() {
        win.removeEventListener("load", loaded);
        win.removeEventListener("unload", cleanup);
        remove?.();
        editors.delete(doc);
      }
      win.addEventListener("load", loaded, { once: true });
      win.addEventListener("unload", cleanup, { once: true });
      editors.set(doc, cleanup);
    }
    return { meetEditor: {
      async register() {
        Services.obs.addObserver(observe, "document-element-inserted");
        context.callOnClose({ close() {
          Services.obs.removeObserver(observe, "document-element-inserted");
          for (const cleanup of editors.values()) cleanup();
          editors.clear();
        }});
      },
    }};
  }
};
