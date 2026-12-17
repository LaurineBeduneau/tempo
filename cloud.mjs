import { createClient } from "@supabase/supabase-js";

const { url, key } = window.tempoConfig;
if (url && key) {
  const client = createClient(url, key, {
    auth: { storageKey: "tempo-auth-v1", detectSessionInUrl: false },
  });
  const auth = client.auth;
  let owner, revision, pendingKey, saving, conflict;
  let changes = 0;
  let refreshing = false;
  let saved = 0;
  const status = (message) => {
    document.querySelector("#sync-status").textContent = message;
  };

  async function request(args = {}) {
    const { data, error } = await client.rpc("tempo_space", {
      workspace: owner, ...args,
    });
    if (error) throw error;
    return data;
  }

  function showConflict() {
    conflict = true;
    status("Une autre version existe. Téléchargez vos changements avant de recharger.");
    document.querySelector("#resolve-sync").hidden = false;
  }

  async function flush() {
    if (saving || conflict || changes === saved) return;
    saving = true;
    try {
      while (changes !== saved) {
        const batch = changes;
        const content = structuredClone(window.tempoCloud.space);
        status("Enregistrement…");
        const result = await request({ expected: revision, content });
        revision = result.revision;
        saved = batch;
        if (saved === changes) localStorage.removeItem(pendingKey);
        else persist();
      }
      status("Synchronisé");
    } catch (error) {
      if (error.code === "PT409") showConflict();
      else status("En attente de connexion. Nouvel essai automatique.");
    } finally {
      saving = false;
    }
  }

  function persist() {
    try {
      localStorage.setItem(pendingKey, JSON.stringify({
        revision, content: window.tempoCloud.space,
      }));
    } catch {
      status("Stockage plein. Gardez cette page ouverte.");
    }
  }

  window.tempoCloud = {
    space: null,
    async open(credential) {
      const { data, error } = credential
        ? await auth.signInWithIdToken({ provider: "google", token: credential })
        : await auth.getSession();
      if (error) throw error;
      if (!data.session) return null;
      const user = data.session.user;
      owner = user.id;
      const remote = await request();
      revision = remote.revision;
      pendingKey = "tempo-pending:" + owner + ":" + crypto.randomUUID();
      this.space = remote.payload || {};
      status("Synchronisé");
      const drafts = Object.keys(localStorage).filter(k => k.startsWith("tempo-pending:" + owner + ":"));
      if (drafts.length) {
        status("Des changements locaux restent à récupérer.");
        document.querySelector("#recover-sync").hidden = false;
      }
      this.empty = !revision && !drafts.length;
      auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_OUT" || (session && session.user.id !== owner)) location.reload();
      });
      return {
        sub: remote.sub,
        email: user.email,
        firstName: user.user_metadata.given_name || user.user_metadata.name?.split(" ")[0] || "vous",
      };
    },
    change() {
      changes++;
      persist();
      queueMicrotask(flush);
    },
    async refresh() {
      if (!this.space || saving || conflict || refreshing) return;
      if (changes !== saved) return flush();
      if (!this.canRefresh?.()) return;
      refreshing = true;
      const before = changes;
      try {
        const latest = await request({ expected: revision });
        if (before !== changes || !this.canRefresh()) return;
        if (latest.revision > revision) {
          this.space = latest.payload;
          this.onUpdate();
          revision = latest.revision;
        }
        if (document.querySelector("#recover-sync").hidden) status("Synchronisé");
      } catch {
        if (before === changes) status("Synchronisation en attente. Nouvel essai automatique.");
      } finally {
        refreshing = false;
      }
    },
    recover() {
      const keys = Object.keys(localStorage).filter(k => k.startsWith("tempo-pending:" + owner + ":"));
      for (const key of keys) {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const draft = JSON.parse(raw);
        if (keys.length === 1 && key !== pendingKey && changes === saved &&
            draft.revision === revision && confirm("Reprendre les modifications locales ? Fermez les autres onglets Tempo avant de continuer.")) {
          this.space = draft.content;
          pendingKey = key;
          this.change();
          return true;
        }
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([raw], {type:"application/json"}));
        link.download = "tempo-" + key.split(":").pop() + ".json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }
      return false;
    },
    async logout() {
      if (saved !== changes && !confirm("Des modifications restent sur cet appareil. Se déconnecter quand même ?")) return;
      const { error } = await auth.signOut({ scope: "local" });
      if (error) status("Déconnexion impossible. Vérifiez votre connexion.");
      else location.reload();
    },
  };
  function refreshVisible() {
    if (document.visibilityState === "visible") window.tempoCloud.refresh();
  }
  window.setInterval(refreshVisible, 10000);
  for (const event of ["online", "focus", "pageshow", "visibilitychange"]) {
    window.addEventListener(event, refreshVisible);
  }
  window.addEventListener("beforeunload", event => {
    if (changes !== saved && !conflict) event.preventDefault();
  });
}
