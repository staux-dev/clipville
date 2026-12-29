# Clipville

A pixel-art office for your [Paperclip](https://github.com/paperclipai/paperclip) agents. Each agent sits in a room,
works when Paperclip runs it, and raises a hand when it is waiting for you. You answer, chat and hand out work without
leaving the office.

Clipville is a Paperclip plugin. Its screen is the office of [Habblaud](https://github.com/marmottajr/habblaud) 1.0.3
by Márcio Junior, wired to Paperclip data instead of local Claude Code sessions.

By [>_ staux](https://staux.dev).

## What you get

- **The office, full screen.** Rooms with your agents, who is working and on which task, who is waiting for a person
  (hand raised) and who failed on the last run. An activity column follows what happens, and a "Social life" window
  keeps the games the characters play apart from the work.
- **Answer from the office.** Questions, confirmations and approval requests open in the agent panel. Approval pages
  open in a sandboxed window, and "Approve" stays locked until you open them. A request belongs to the person who asked
  for the task: only they get the card and the raised hand. Everyone else sees the agent as "Waiting for <name>".
- **Chat and hand out work.** Talk to any agent, create a task for your coordinator, comment on open tasks, attach
  files (or paste a screenshot) and follow the task in the same window, with a typing indicator while the agent runs.
  Below the agent's status, the chat lists your open requests with that agent and where each one stands, including
  which agent is working on which step.
- **Message center.** The new replies counter in the top bar opens a list of everything you haven't read yet: chat
  messages and replies on tasks you asked for. Each row shows who replied, where the task stands (completed, cancelled,
  working now, waiting for you...), the request it is a step of, and how the reply starts. Open a reply next to the list,
  or mark it as read without opening it, with undo. Nothing is deleted: it is the same per-person read mark Paperclip
  sets when you open a task.
- **Request forms.** A button in a coordinator's panel can open a form you define in the office configuration (key
  `forms`, edited through Export and Import; `habblaud/form-format.js` checks it): fields, sections that show up
  depending on the answers, and files. Sending it creates a task for that agent with the answers
  in a JSON block. A form can also add the web addresses it asks for to a research agent's network allowlist.
- **Plan usage in the top bar.** One card per Claude subscription account, with the 5-hour and weekly windows and when
  each one resets. The numbers cover the whole account. They come from the latest run of an agent on that account
  (Claude Code writes them in the run log) or, with the usage meter turned on (below), from a measurement every 5
  minutes while someone has Clipville on screen; the newest number wins. Agents on a Codex subscription get a card
  too, read from Paperclip's own usage reader. Cards keep a fixed size: when they don't all fit, arrows on each side
  page through them. Two connections to the same subscription can be marked as one ("Same subscription as") and share
  a card. Agents set to run on the requester's account show the account of the person each run was for.
- **Who is in the office.** A row of faces next to the Paperclip button shows who has Clipville open right now, you
  first. A greyed-out face means none of that person's Clipville tabs is visible.
- **Configure the office from the screen.** Rooms, who sits where, the name and colour of each AI account, and the
  name shown under each person's face. Only the company owner and admins can change it. Rename rooms right on the map.
- **Characters.** Each agent gets a character built in Habblaud's editor (plus a wizard hat, helmet, hood, crown, long
  beard, swept-back hair and a greying beard). Saved per company.
- **"My day" and the timelapse.** Where the office's time went: work, time spent waiting for a person, runs and
  errors, requests, tokens and cost (what was really charged, and what the runs would cost on API pricing), by hour,
  room and account. The timelapse replays a whole day on the map. During a replay nothing that writes is available,
  because the office on screen is from another moment.
- **English and Brazilian Portuguese.**

## How it works

- The office page is a file of the plugin, served by Paperclip on its own origin. It reads the Paperclip API from the
  browser **with the session of the person looking at it**. Anything it writes (answers, messages, tasks, comments)
  goes out with that same session, so Paperclip's own permissions apply.
- The plugin worker stores only two things, in the plugin state, per company: the office configuration and the
  characters. It accepts writes only from a person who is `owner` or `admin` of the company, never from an agent.
- Who has Clipville open lives only in the worker's memory. Each open screen checks in every 30 seconds, and each tab
  counts on its own: a person shows up in colour if any of their tabs is visible. A tab that has not checked in for 90
  seconds drops out, so a closed tab leaves the row within 2 minutes. Only active members of the company are accepted,
  and nothing is written.
- Plan usage is read in the browser, with the viewer's session, from the run log (the same route Paperclip's own run
  page uses). Clipville reads at most the first and the last 64 KB of the log, keeps only the usage notice and drops
  the rest right away.
- The usage meter runs in the plugin worker. Its key is a company secret in Paperclip's secret store, and the plugin
  config (`usageMeters`) only points to it. Every 5 minutes, and only while a member of the company has Clipville on
  screen, the worker asks Paperclip for the key, runs `claude` with the smallest possible question (Haiku answers
  "ok", with no tools and no history), with the key only in that process's environment and a temporary home folder
  deleted right after, and keeps only the usage numbers, in memory. The numbers go out with the check-in answer, only
  to members of the same company. The key is never written to a log, and never sent to the screen.
- Codex cards are read in the browser, with the viewer's session, from Paperclip's usage reader
  (`GET /api/companies/<company id>/ai-connections/<connection id>/usage`), at most every 5 minutes. It uses no quota.
- If the external meter (the one before 0.10.0, below) is installed, the worker also reads its folder (at most every 10
  seconds, small files only, each one checked).
- The plugin stores no key in its own files or state: the meter's key stays encrypted in Paperclip's secret store, and
  "Turn off" deletes it from there.
- "My day" and the timelapse are rebuilt in the browser from Paperclip's run history (the last 1,000 runs, up to 30
  days). Nothing is recorded.
- A request form changes one thing outside the plugin, and only when it has address fields tied to an agent: the
  browser adds those sites to that agent's `networkAllowlist` through the Paperclip API, with the sender's session, so
  Paperclip's permissions decide. If that write fails, the task is created anyway, with a note saying so.
- Every call to Paperclip has a time limit (25 seconds to read, 45 to send an answer, 5 minutes to upload a file), so
  a request that never comes back can't leave a button stuck.

## Requirements

- Paperclip **2026.1117.0** (the version Clipville is tested on), with plugins enabled and an instance admin account.
- Docker on the Paperclip host, to build.
- Git, to fetch Habblaud 1.0.3.
- For the usage meter: Claude Code (the `claude` program) on the Paperclip host, on the PATH of the Paperclip process
  (or its full path in the plugin config, `claudeCommand`), and a Paperclip instance admin to turn it on.

## Build and install

On the Paperclip host, as root:

```bash
# 1. Habblaud 1.0.3 and its Docker image (Node 24), used only to compile
git clone https://github.com/marmottajr/habblaud.git /opt/habblaud
cd /opt/habblaud && git checkout v1.0.3 && docker build -t habblaud:local .

# 2. Clipville
git clone https://github.com/staux-dev/clipville.git /root/clipville/src
CV_PAPERCLIP_MODULES=/path/to/paperclip/node_modules bash /root/clipville/src/build.sh
```

`CV_PAPERCLIP_MODULES` is the `node_modules` folder of your Paperclip install, the one that contains
`@paperclipai/plugin-sdk`. The build applies one patch to Habblaud, copies Clipville's own files, runs the tests,
compiles in a container (package install scripts are not run) and publishes the plugin to `/opt/clipville`. The
previous build is kept in `/opt/clipville.anterior`. Every path can be changed; see the top of `build.sh`. With
`CV_SO_MONTAR=1` it only builds, into `/root/clipville/out`, without publishing.

Then install it in Paperclip, as an instance admin:

```
POST /api/plugins/install
{"packageName": "/opt/clipville", "isLocalPath": true}
```

Open it from the **Clipville** button in Paperclip's top bar, or at `/<COMPANY-PREFIX>/clipville`. Then open the gear,
"Configure office…", to create your rooms and name your AI accounts.

### Updating

- If `plugin/manifest.js` did not change, rebuilding is enough: the new screen loads on the next page refresh.
- If the manifest changed (version or permissions), Paperclip has to read the plugin again. With **no agent running**,
  uninstall it **without** `purge` (`DELETE /api/plugins/<plugin id>`) and install it again as above. The plugin id,
  the address and the stored configuration and characters stay.
- **Do not use `POST /api/plugins/<id>/upgrade`.** Paperclip 2026.1117.0 refuses an update that asks for a new
  permission, and the attempt also disables the plugin.
- 0.10.0 asks for a new permission (`secrets.read-ref`, for the usage meter), so updating from an earlier version
  needs the reinstall above.

### The usage meter

Without it, a Claude plan usage card only changes when an agent runs, so what you use in Claude Code on your computer
or on claude.ai shows up only after the next agent run. With it, the card shows the usage of right now. Only a
Paperclip instance admin can turn it on, change its key or turn it off; other members see whether it is on.

1. On your computer, run `claude setup-token`, sign in with the subscription's account and copy the key shown at the
   end (a single line starting with `sk-ant-`). The key is inference-only and lasts one year; you can revoke it in
   your Claude account settings.
2. In Clipville, open the gear, then "Configure office…", tab "AI accounts". Under the account, in "Usage meter",
   click "Turn on the meter…", paste the key and click "Save and turn on". It saves right away.

The first measurement arrives within a minute while someone has Clipville on screen. Each measurement is a real (tiny)
request, so it uses a little of the account's 5-hour window; that is why the meter only runs while someone is looking.
When you open Clipville after a while with nobody looking, the card shows the last number, with its age, for about
half a minute, until the new measurement arrives. "Change the key…" stores the new key before deleting the old one;
"Turn off" deletes the key. If a measurement fails (revoked key, no Claude Code on the host, Anthropic down), the
"Usage meter" block and the card's tooltip say why.

### Optional: the external meter (before 0.10.0)

Since 0.10.0 you don't need it: the usage meter above replaces it. It still works, for installs that want a
measurement all day, whether or not anyone is looking; if both are on, the newest number wins. The external meter
(`meter/meter.mjs`, no AI, no packages) asks Claude Code
the smallest possible question every 5 minutes (Haiku answers "ok", with no tools and no history) using the account's
subscription token, and reads the usage notice that comes back with the answer: how much of the 5-hour and weekly
windows the whole account has used, and when each resets. It writes only those numbers, one small file per account,
to `/var/lib/clipville-usage`, and the Clipville worker passes them on to the screen. Each measurement uses a little of
the account's own 5-hour window, because it is a real (tiny) request.

On the Paperclip host, as root:

1. Create a user just for the meter, with no login, and a home folder (the unit files use `medidor` and
   `/var/lib/medidor`; change both if you pick another name).
2. As that user, run `claude setup-token` (inside tmux, because it asks you to paste a code), open the link with the
   subscription's account and paste the code. Save the token it prints to `/var/lib/medidor/chave`, mode 600, owned by
   the meter user, and nowhere else. The token is inference-only and lasts one year; you can revoke it in your Claude
   account settings.
3. Create `/var/lib/clipville-usage`, owned by the meter user, mode 755 (the Clipville worker only reads it).
4. Copy `meter/meter.mjs` to `/usr/local/lib/clipville-meter/meter.mjs` (owned by root, mode 644).
5. Copy `meter/clipville-meter.env.example` to `/etc/clipville-meter.env` and fill in your company id and the id of the
   AI connection that uses the subscription (`GET /api/companies/<company id>/ai-connections`, the one with
   `"method": "subscription"`).
6. Copy `meter/clipville-meter.service` and `meter/clipville-meter.timer` to `/etc/systemd/system/` and run
   `systemctl daemon-reload && systemctl enable --now clipville-meter.timer`.

Check it with `journalctl -u clipville-meter.service -n 5 -o cat`: each measurement writes a line such as
"medidor: 5 h 39%, semana 33% (4995 ms).". If a measurement fails (expired or revoked token, service down), the last
file stays, the card greys out after 30 minutes, and the next agent run takes over. To turn it off, run
`systemctl disable --now clipville-meter.timer` and delete the file in `/var/lib/clipville-usage`.

## Things to know

- `/_plugins/clipville/ui/...` returns a 500 in Paperclip 2026.1117.0: the address needs the plugin id. The entry
  page and the toolbar button look it up by themselves.
- In Paperclip's "Streamlined UI" the left menu does not show plugin items, which is why the entry point is the
  top-bar button.
- Paperclip's plugin bridge also accepts agent API keys. Clipville's worker refuses agents, but if your agents can
  reach the Paperclip API, consider blocking non-GET requests to `/api/plugins` for them, as any other plugin you
  install may not.
- Without the usage meter, a Claude plan usage card has numbers only after an agent on that account has run, and it
  changes when an agent runs. API key accounts have no 5-hour or weekly window, so they get no card.
- The usage meter asks for its own key because it can't use the one Paperclip already keeps for the AI connection:
  that one is a personal secret, and Paperclip hands a plugin only company secrets. Paperclip's usage reader doesn't
  help for Claude either: it answers "permission denied" for a subscription connected with a `setup-token` key.
- The Codex card shows up once an agent runs on a Codex subscription. So far it has been tested with simulated data
  only.
- In Paperclip, a personal AI connection is visible only to its owner. Other members still get its card: Clipville
  takes the connection from the agents that use it, with the name set in "Configure office…" and the same numbers.
- On Windows, Chrome also reports a minimized window, or one fully covered by another window, as hidden: that person's
  face greys out until they come back to it.
- Someone who only has Paperclip open, and not Clipville, does not show up in the row of faces: Paperclip does not
  track who is online.
- A person's face is drawn from their user id. To give someone a specific face, store a character under the key
  `user:<user id>` (it goes through Export and Import with the agents' characters). There is no face editor for people
  yet.
- Some Habblaud features do not apply here and are hidden: Claude Code session history, deliveries, subagent counter,
  terminal and demo mode.
- Code comments are in Brazilian Portuguese.

## Credits and license

Clipville is released under the MIT License (see `LICENSE`), © 2026 Staux Dev.

It is built on Habblaud 1.0.3, © 2026 Márcio Junior, MIT License, and bundles the Paperclip plugin SDK, © Paperclip
AI, MIT License. Both license texts ship inside the built package. Details in `NOTICE.md`.
