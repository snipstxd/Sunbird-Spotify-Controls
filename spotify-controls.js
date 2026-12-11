// @description Spotify player above your user panel: cover, song, progress, shuffle/prev/play/next/repeat (like Vencord's SpotifyControls). Controls need Spotify Premium.
// @version 1.6.5
// @author Snipst
// @permissions http discord-read discord-write
"use strict";
(() => {
  const API = "https://api.spotify.com/v1/me/player";

  const svg = (d) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="${d}"/></svg>`;
  const ICONS = {
    play: svg("M8 5.14v13.72a1 1 0 0 0 1.52.85l10.6-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"),
    pause: svg("M6 5h4v14H6zM14 5h4v14h-4z"),
    next: svg("M5 5.6v12.8a1 1 0 0 0 1.55.83L15 13.2V18a1 1 0 0 0 2 0V6a1 1 0 0 0-2 0v4.8L6.55 4.77A1 1 0 0 0 5 5.6z"),
    prev: svg("M19 5.6v12.8a1 1 0 0 1-1.55.83L9 13.2V18a1 1 0 0 1-2 0V6a1 1 0 0 1 2 0v4.8l8.45-6.03A1 1 0 0 1 19 5.6z"),
    shuffle: svg("M17 3l4 4-4 4V8h-2.4l-2.6 3.2-1.3-1.6L13.6 6H17V3zM3 6h3.4l8.2 10H17v-3l4 4-4 4v-3h-3.4L5.4 8H3V6zm0 10h2.4l2.6-3.2 1.3 1.6L6.4 18H3v-2z"),
    repeat: svg("M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"),
    smartShuffle: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M17 3l4 4-4 4V8h-2.4l-2.6 3.2-1.3-1.6L13.6 6H17V3zM3 6h3.4l8.2 10H17v-3l4 4-4 4v-3h-3.4L5.4 8H3V6zm0 10h2.4l2.6-3.2 1.3 1.6L6.4 18H3v-2z"/><path fill="currentColor" d="M20 0l.7 1.8L22.5 2.5l-1.8.7L20 5l-.7-1.8L17.5 2.5l1.8-.7z"/></svg>`,
    repeatOne: svg("M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z"),
  };

  const settings = phoenix.settings.define({
    hideWhenPaused: {
      type: "switch",
      title: "Hide when paused",
      description: "Only show the player while something is playing",
      default: false,
      onChange: () => render(),
    },
    showAlbum: {
      type: "switch",
      title: "Show album name",
      description: "Adds the album under the artist",
      default: true,
      onChange: () => render(),
    },
    textWidth: {
      type: "number",
      title: "Text width (%)",
      description: "Where long names get cut off with \u2026. Raise it if names are cut too early, lower it if they still run off the edge.",
      default: 100,
      onChange: () => render(),
    },
    prevRestarts: {
      type: "switch",
      title: "Previous restarts the song",
      description: "Like Spotify: Previous goes back to the start if the song is past 3 seconds",
      default: true,
    },
  });

  // ---------- Spotify token (through your Discord Spotify connection, like Vencord) ----------
  let connectionId = null;
  let token = null;
  let tokenAt = 0;

  async function getToken(force) {
    if (!force && token && Date.now() - tokenAt < 50 * 60 * 1000) return token;
    if (!connectionId) {
      const res = await phoenix.discord.get("/users/@me/connections");
      const conn = res.ok ? res.json().find((c) => c.type === "spotify") : null;
      if (!conn) return (token = null);
      connectionId = conn.id;
    }
    const res = await phoenix.discord.get(`/users/@me/connections/spotify/${connectionId}/access-token`);
    if (!res.ok) {
      connectionId = null;
      return (token = null);
    }
    token = res.json().access_token;
    tokenAt = Date.now();
    return token;
  }

  async function spotify(method, path = "", body, retried) {
    const tok = await getToken(false);
    if (!tok) return null;
    const res = await phoenix.fetch(API + path, {
      method,
      headers: { Authorization: "Bearer " + tok, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (res.status === 401 && !retried) {
      await getToken(true);
      return spotify(method, path, body, true);
    }
    return res;
  }

  // ---------- State ----------
  let state = null; // { title, artist, image, url, playing, progress, duration, shuffle, repeat, at }
  let premiumWarned = false;

  async function poll() {
    let res;
    try {
      res = await spotify("GET", "?additional_types=episode");
    } catch (err) {
      // Right after Discord starts there's no session yet; the next poll retries.
      if (!/no session/.test(String(err))) phoenix.log.error("spotify-controls: " + err);
      return;
    }
    if (!res || res.status === 204 || !res.ok) {
      state = null;
      return render();
    }
    let data;
    try {
      data = res.json();
    } catch {
      state = null;
      return render();
    }
    const item = data?.item;
    if (!item) {
      state = null;
      return render();
    }
    const images = item.album?.images || item.images || item.show?.images || [];
    state = {
      title: item.name || "Unknown",
      album: item.album?.name || "",
      artist: item.artists ? item.artists.map((a) => a.name).join(", ") : item.show?.name || "",
      image: (images[images.length - 1] || images[0])?.url,
      url: item.external_urls?.spotify,
      albumUrl: item.album?.external_urls?.spotify || item.show?.external_urls?.spotify,
      playing: !!data.is_playing,
      progress: data.progress_ms || 0,
      duration: item.duration_ms || 0,
      shuffle: !!data.shuffle_state,
      smart: !!data.smart_shuffle,
      repeat: data.repeat_state || "off",
      at: Date.now(),
    };
    render();
  }

  async function command(method, path, optimistic) {
    if (state && optimistic) {
      optimistic(state);
      render();
    }
    try {
      const res = await spotify(method, path);
      if (res && res.status === 403 && !premiumWarned) {
        premiumWarned = true;
        phoenix.ui.toast("Spotify controls need Spotify Premium");
      }
    } catch {}
    await phoenix.sleep(350);
    await poll();
  }

  // ---------- Slash commands: /seek, /song, /album ----------
  // Pulls an option value out of whatever shape Sunbird hands execute().
  function optionValue(args, name) {
    for (const a of args) {
      if (a == null) continue;
      if (typeof a === "string" || typeof a === "number") return String(a);
      const opts = a.options ?? a.args ?? a.values ?? a;
      if (Array.isArray(opts)) {
        const hit = opts.find((o) => o?.name === name);
        if (hit) return String(hit.value);
      } else if (opts && typeof opts === "object" && name in opts) {
        const v = opts[name];
        return String(v && typeof v === "object" && "value" in v ? v.value : v);
      }
    }
    return "";
  }

  // "1:30", "90", "1:02:03" -> milliseconds; "+10" / "-15" are relative to now.
  function parseTime(text) {
    const t = text.trim();
    const rel = /^[+-]/.test(t) ? (t[0] === "-" ? -1 : 1) : 0;
    const parts = t.replace(/^[+-]/, "").split(":").map(Number);
    if (!parts.length || parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    const secs = parts.reduce((acc, n) => acc * 60 + n, 0);
    return rel ? position() + rel * secs * 1000 : secs * 1000;
  }

  // Posts a message in the channel the command was used in, from your account (works in servers too).
  async function sendAsMe(args, content) {
    const ctx = [...args].reverse().find((a) => a && typeof a === "object" && a.channelId);
    if (!ctx) return phoenix.ui.toast("Couldn't tell which channel this is");
    const nonce = String(BigInt(Date.now() - 1420070400000) << 22n);
    const res = await phoenix.discord.request(`/channels/${ctx.channelId}/messages`, {
      method: "POST",
      body: { content, nonce, tts: false, flags: 0 },
    });
    if (res && !res.ok) {
      phoenix.log.error(`spotify-controls: sending failed with ${res.status}: ${String(res.text()).slice(0, 200)}`);
      phoenix.ui.toast(`Couldn't send the link (${res.status})`);
    }
  }

  async function fresh() {
    await poll();
    return state;
  }


  phoenix.commands.register({
    name: "seek",
    description: "Jump to a time in the current Spotify song, like 1:30, 90, +10 or -15",
    options: [{ name: "time", type: "text", description: "1:30, 90 (seconds), +10 or -15", required: true }],
    async execute(...args) {
      const s = await fresh();
      if (!s) return phoenix.ui.toast("Nothing is playing on Spotify");
      const ms = parseTime(optionValue(args, "time"));
      if (ms == null) return phoenix.ui.toast("Use a time like 1:30, 90, +10 or -15");
      const target = Math.max(0, Math.min(Math.round(ms), Math.max(0, s.duration - 1000)));
      await command("PUT", `/seek?position_ms=${target}`, (st) => ((st.progress = target), (st.at = Date.now())));
      phoenix.ui.toast(`Jumped to ${fmt(target)}`);
    },
  });

  phoenix.commands.register({
    name: "song",
    description: "Send the Spotify song you're listening to",
    async execute(...args) {
      const s = await fresh();
      if (!s?.url) return phoenix.ui.toast("Nothing is playing on Spotify");
      await sendAsMe(args, s.url);
    },
  });

  phoenix.commands.register({
    name: "album",
    description: "Send the album of the Spotify song you're listening to",
    async execute(...args) {
      const s = await fresh();
      if (!s?.albumUrl) return phoenix.ui.toast("Nothing is playing on Spotify");
      await sendAsMe(args, s.albumUrl);
    },
  });

  // ---------- Message actions: play Spotify links in your Spotify app ----------
  const LINK_RE = /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]{10,})/;

  async function linkFrom(args) {
    let text = "";
    try {
      text = JSON.stringify(args);
    } catch {}
    let m = LINK_RE.exec(text);
    if (m) return { type: m[1], id: m[2] };
    // Only an id came through: look the message up in Discord's local cache.
    const id = (/"(?:messageId|message_id|id)":"(\d{15,})"/.exec(text) || [])[1];
    if (!id) return null;
    try {
      const rows = await phoenix.stores.sql("SELECT v FROM messages WHERE k LIKE ? LIMIT 1", "%" + id.padStart(20, "0"));
      m = rows[0] && LINK_RE.exec(String(rows[0].v));
      return m ? { type: m[1], id: m[2] } : null;
    } catch {
      return null;
    }
  }

  async function playLink(args, queue) {
    const link = await linkFrom(args);
    if (!link) return phoenix.ui.toast("No Spotify link in this message");
    const uri = `spotify:${link.type}:${link.id}`;
    let res;
    try {
      if (queue) {
        if (link.type !== "track" && link.type !== "episode") return phoenix.ui.toast("Only songs and episodes can be queued");
        res = await spotify("POST", `/queue?uri=${encodeURIComponent(uri)}`);
      } else if (link.type === "track" || link.type === "episode") {
        res = await spotify("PUT", "/play", { uris: [uri] });
      } else {
        res = await spotify("PUT", "/play", { context_uri: uri });
      }
    } catch (err) {
      return phoenix.ui.toast("Couldn't reach Spotify");
    }
    if (!res) return phoenix.ui.toast("Spotify isn't connected to Discord");
    if (res.status === 404) return phoenix.ui.toast("Open Spotify on a device first");
    if (res.status === 403) return phoenix.ui.toast("This needs Spotify Premium");
    if (!res.ok) return phoenix.ui.toast(`Spotify said no (${res.status})`);
    phoenix.ui.toast(queue ? "Added to your Spotify queue" : "Playing in Spotify");
    await phoenix.sleep(400);
    await poll();
  }

  const hasLinkSync = (args) => {
    try {
      const text = JSON.stringify(args);
      return LINK_RE.test(text);
    } catch {
      return true;
    }
  };

  const removeActions = [
    phoenix.ui.addMessageAction({
      label: "Play in Spotify",
      icon: ICONS.play,
      visible: (...args) => hasLinkSync(args),
      onPress: (...args) => playLink(args, false),
    }),
    phoenix.ui.addMessageAction({
      label: "Add to Spotify queue",
      icon: ICONS.next,
      visible: (...args) => hasLinkSync(args),
      onPress: (...args) => playLink(args, true),
    }),
  ];

  // ---------- UI ----------
  // Sunbird's panel clips long text without "…", so shorten it here.
  // Widths are rough estimates in "em" for the panel's font, tuned to the default sidebar width.
  const charWidth = (ch) => {
    if (ch === " ") return 0.3;
    if ("il.,'|!:;jI".includes(ch)) return 0.28;
    if ("ftr()[]-".includes(ch)) return 0.38;
    if ("mwMW@".includes(ch)) return 0.88;
    if (/[A-Z]/.test(ch)) return 0.68;
    if (/[0-9]/.test(ch)) return 0.58;
    if (ch.charCodeAt(0) > 0x2e80) return 1; // CJK and other wide scripts
    return 0.55;
  };
  const textWidth = (text) => [...text].reduce((sum, ch) => sum + charWidth(ch), 0);
  function fit(text, budget) {
    if (!text) return text;
    const max = budget * (Number(settings.textWidth) > 0 ? Number(settings.textWidth) : 100) / 100;
    if (textWidth(text) <= max) return text;
    const chars = [...text];
    let width = 0.6; // room for the "…"
    let cut = 0;
    while (cut < chars.length && width + charWidth(chars[cut]) <= max) width += charWidth(chars[cut++]);
    return chars.slice(0, cut).join("").replace(/[\s,.(\-]+$/, "") + "\u2026";
  }
  const TITLE_EM = 16.6; // the bold song name
  const LINE_EM = 19; // the smaller artist and album lines

  const fmt = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  const position = () =>
    !state ? 0 : Math.min(state.duration, state.progress + (state.playing ? Date.now() - state.at : 0));

  let panel = null;

  function spec() {
    const pos = position();
    const nextRepeat = { off: "context", context: "track", track: "off" }[state.repeat] || "off";
    return {
      title: fit(state.title, TITLE_EM),
      subtitle:
        settings.showAlbum && state.album
          ? `${fit(state.artist, LINE_EM)}\n${fit(state.album, LINE_EM)}`
          : fit(state.artist, LINE_EM),
      image: state.image,
      progress: {
        value: state.duration ? pos / state.duration : 0,
        start: fmt(pos),
        end: fmt(state.duration),
      },
      buttons: [
        {
          label: "Shuffle",
          // Smart shuffle (set in the Spotify app) shows a sparkle; Spotify's API can only turn plain shuffle on/off.
          icon: state.smart ? ICONS.smartShuffle : ICONS.shuffle,
          active: state.shuffle || state.smart,
          onPress: () => {
            const on = !(state.shuffle || state.smart);
            command("PUT", `/shuffle?state=${on}`, (s) => ((s.shuffle = on), (s.smart = false)));
          },
        },
        {
          label: "Previous",
          icon: ICONS.prev,
          onPress: () =>
            settings.prevRestarts && position() > 3000
              ? command("PUT", "/seek?position_ms=0", (s) => ((s.progress = 0), (s.at = Date.now())))
              : command("POST", "/previous"),
        },
        {
          label: state.playing ? "Pause" : "Play",
          icon: state.playing ? ICONS.pause : ICONS.play,
          onPress: () =>
            command("PUT", state.playing ? "/pause" : "/play", (s) => {
              s.progress = position();
              s.at = Date.now();
              s.playing = !s.playing;
            }),
        },
        { label: "Next", icon: ICONS.next, onPress: () => command("POST", "/next") },
        {
          label: "Repeat",
          icon: state.repeat === "track" ? ICONS.repeatOne : ICONS.repeat,
          active: state.repeat !== "off",
          onPress: () => command("PUT", `/repeat?state=${nextRepeat}`, (s) => (s.repeat = nextRepeat)),
        },
      ],
    };
  }

  function render() {
    const show = state && !(settings.hideWhenPaused && !state.playing);
    if (!show) {
      if (panel) {
        panel();
        panel = null;
      }
      return;
    }
    if (panel) panel.update(spec());
    else panel = phoenix.ui.addUserPanel(spec());
  }

  // ---------- Loop (no timers in the runtime, so sleep-based) ----------
  let alive = true;
  phoenix.onUnload(() => {
    alive = false;
    removeActions.forEach((off) => typeof off === "function" && off());
    if (panel) panel();
    panel = null;
  });

  (async () => {
    let sincePoll = Infinity;
    while (alive) {
      // Poll Spotify every 3s while playing, every 10s otherwise; tick the progress bar every second.
      const every = state?.playing ? 3000 : 10000;
      if (sincePoll >= every) {
        sincePoll = 0;
        await poll();
      } else if (state?.playing && panel) {
        if (state.duration && position() >= state.duration) sincePoll = every; // song ended: refresh now
        else panel.update(spec());
      }
      await phoenix.sleep(1000);
      sincePoll += 1000;
    }
  })();
})();
