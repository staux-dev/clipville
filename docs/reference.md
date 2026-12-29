# Reference

[Docs](README.md) &middot; [Português](pt-BR/reference.md)

The details, for when you need them.

- [The configuration file](#the-configuration-file)
- [Request forms](#request-forms)
- [Approvals with a page](#approvals-with-a-page)
- [Plan usage](#plan-usage)
- [Security and privacy](#security-and-privacy)
- [Good to know](#good-to-know)
- [Development](#development)

## The configuration file

Rooms, seats, account names and people are set on the screen, under Settings, **Configure office**. The **Advanced** tab exports all of it to a file and imports it back, which is how you make a backup, copy an office to another company or reach the few options that have no button.

```json
{
  "version": 1,
  "rooms": [
    { "id": "front-office", "name": "Front office", "agents": ["Ada"] },
    { "id": "content", "name": "Content", "agents": ["Theo", "Mia", "Nina"] }
  ],
  "fallbackRoom": "Lobby",
  "accounts": [
    { "match": "My Claude", "name": "Claude Max", "short": "M", "color": "#d97757" }
  ],
  "orders": { "to": ["Ada"] }
}
```

Agents can be written by name or by their id in Paperclip. The export uses ids, which survive a change of name.

| Field | What it does |
| --- | --- |
| `rooms` | The rooms, in the order of the building. `id` uses lowercase letters, numbers and hyphens. Up to 30 rooms, names of up to 40 letters |
| `fallbackRoom` | The name of the general room, where agents without a room stay |
| `titles` | The job title shown for an agent, when you want one different from Paperclip's |
| `hide` | Agents that don't show up on the map |
| `hideProcessAgents` | `true` hides the agents that are plain programs, with no AI (Paperclip's `process` type) |
| `accounts` | For each AI connection (`match` is its id or name): name, one or two letters, and color. `sameAs` says that it is the same subscription as another connection, so both share one card |
| `people` | The name shown under each person's face. `match` is the person's id in Paperclip |
| `orders` * | Who can receive a new task: `to` is a list of agents, or `"any"`. Without it, whoever has no boss. `byUser` picks the default coordinator of each person |
| `forms` * | [Request forms](#request-forms) |
| `publish` * | Says which approvals [publish a page](#approvals-with-a-page), and where |
| `looks` * | `"f"` or `"m"`: which kind of character an agent draws when it has none saved |
| `createAgent` * | `false` hides the New agent button |

\* Only in the file. The limit is 64 KB. If something is wrong, the import says what it is and changes nothing.

The exported file also carries the characters. To give a person a specific face, use the key `user:` followed by the person's id.

## Request forms

<p align="center"><img src="images/en/form.png" alt="A request form for a new campaign" width="640"></p>

A form is a button in the coordinator's panel. It asks what the job always needs, so the agent doesn't have to come back with questions. When you send it, it becomes a task, with the answers written out and also in a JSON block the agent can read without guessing.

```json
"forms": [
  {
    "id": "campaign",
    "agent": "Ada",
    "label": "New campaign",
    "intro": "The more you fill in, the fewer questions come back.",
    "title": "Campaign: {product}",
    "fields": [
      { "id": "product", "type": "text", "label": "Product", "required": true },
      { "id": "date", "type": "date", "label": "Launch date", "required": true },
      { "id": "offer", "type": "select", "label": "Launch offer", "default": "none",
        "options": [
          { "value": "none", "label": "No offer" },
          { "value": "discount", "label": "Discount" }
        ] },
      { "id": "percent", "type": "number", "label": "Discount (%)", "min": 1, "max": 90,
        "when": { "field": "offer", "is": ["discount"] } },
      { "id": "links", "type": "urls", "label": "Pages to look at" }
    ]
  }
]
```

- **Types:** `section` (a heading), `text`, `textarea`, `number`, `money`, `date`, `url`, `urls`, `select`, `multi` and `list` (a small table with its own fields).
- **`id`** of a field: lowercase letters, numbers and `_`, starting with a letter. The `value` of an option can also have hyphens.
- **`when`** shows the field only after a certain choice in an earlier `select` or `multi`.
- **`title`** can use the answers of text and choice fields, between braces.
- **`files: false`** removes the attachments.
- **`sites`** (`{ "agent": "Iris", "fields": ["links"] }`) adds the addresses typed in the form to that agent's network allowlist, so it can open them. It is done with the sender's permissions.

Up to 5 forms, with 90 fields each.

## Approvals with a page

When an agent asks for approval in Paperclip, Clipville shows the title, the summary, the risks and the recommendation. To show the page as well, the agent attaches the HTML file to the task and puts the id of the attachment in the request, in the `anexo_id` field ("anexo" is Portuguese for attachment). Paste this in the coordinator's instructions:

````markdown
When the work is a page, attach the HTML file to the task and ask for approval
like this:

```json
POST /api/companies/{companyId}/approvals
{
  "type": "request_board_approval",
  "requestedByAgentId": "{your agent id}",
  "issueIds": ["{task id}"],
  "payload": {
    "title": "Publish the winter blend page?",
    "summary": "The page, the newsletter and the banner are ready.",
    "risks": ["Free shipping over $40 goes live together with the page."],
    "recommendedAction": "Publish now.",
    "anexo_id": "{attachment id}"
  }
}
```
````

The page has to be a single HTML file of up to 5 MB. It opens in a window with scripts, forms and links turned off, so nothing in it can reach your Paperclip.

If a program of yours publishes the page after the approval, tell Clipville where it goes, and the button becomes **Approve and publish**, with the final address on the card:

```json
"publish": { "action": "publish_page", "url": "https://example.com/{pasta}/{nome}" }
```

The request then also carries `"acao": "publish_page"`, `"pasta"` (the folder) and `"nome"` (the page name). Clipville only shows the address. The publishing is up to your program.

## Plan usage

Each Claude or ChatGPT subscription used by your agents gets a card in the top bar, with the 5-hour window, the week and when each one resets. The numbers are of the whole account, including what you use outside the office. An account that pays by API key has no such windows, so it has no card.

Where the number comes from:

- **From the runs.** Claude Code reports its usage in the log of each run, and the card shows the most recent one. We tested this with agents set to the **Claude CLI** engine in Paperclip. If your card stays empty, use the meter.
- **From Paperclip**, for Codex accounts. So far this was tested only with simulated data.
- **From the usage meter**, which is optional.

### Usage meter

The meter keeps a Claude card up to date even when no agent is running. Every 5 minutes, and only while someone has Clipville on the screen, it asks Haiku the smallest possible question and reads the usage that comes with the answer. It takes a tiny bit of the plan.

1. On your computer, run `claude setup-token`, sign in with the account of the subscription and copy the key that starts with `sk-ant-`. It lasts one year, can only be used to talk to the model, and can be revoked in your Claude account settings.
2. In Clipville, open **Configure office**, **AI accounts**. Under the account, click **Turn on the meter**, paste the key and save.

It needs Claude Code installed on the machine that runs Paperclip, and only an instance administrator can turn it on. The key goes to Paperclip's encrypted secrets and never comes back to the screen. **Turn off** deletes it. If a measurement fails, the card's tooltip says why.

<details>
<summary><strong>A meter that runs all day, outside Paperclip</strong></summary>
<br>

[`meter/meter.mjs`](../meter/meter.mjs) does the same measurement as a systemd timer, whether or not someone is looking. You only need it if you want that. If both are on, the newest number wins.

On the Paperclip machine, as root:

1. Create a user for the meter, without a login, and its home folder. The unit files use `medidor` and `/var/lib/medidor`.
2. As that user, run `claude setup-token` and save the key in `/var/lib/medidor/chave`, with mode 600.
3. Create `/var/lib/clipville-usage`, owned by that user, with mode 755.
4. Copy `meter/meter.mjs` to `/usr/local/lib/clipville-meter/meter.mjs`.
5. Copy `meter/clipville-meter.env.example` to `/etc/clipville-meter.env` and fill in the ids of the company and of the AI connection.
6. Copy the `.service` and `.timer` files to `/etc/systemd/system/` and run `systemctl daemon-reload && systemctl enable --now clipville-meter.timer`.

To check it: `journalctl -u clipville-meter.service -n 5 -o cat`. To turn it off: `systemctl disable --now clipville-meter.timer`, and delete the file in `/var/lib/clipville-usage`.
</details>

## Security and privacy

- **Your sign-in, your permissions.** The screen talks to Paperclip with the session of whoever is looking. Answers, messages and tasks go out in that person's name.
- **What is stored.** Only the office configuration and the characters, in the plugin's own storage inside Paperclip. The server accepts changes only from a person who is owner or admin of the company, never from an agent.
- **What is not stored.** Who is online lives in memory and disappears within 2 minutes. My day and the timelapse are rebuilt from Paperclip's history every time.
- **Pages from agents** open in a sealed frame: no scripts, no forms, no access to your session.
- **Keys.** The only key Clipville uses is the usage meter's. It stays in Paperclip's encrypted secrets and is read only at the moment of measuring.
- **Plugins and agents.** Paperclip's plugin routes also accept agent keys. Clipville refuses them. If you install other plugins and your agents can reach the Paperclip API, consider blocking their writes to `/api/plugins`.
- **Chats aren't secret.** In Paperclip, whoever can open the chat's task can read it.

Found a security problem? Open an issue without the details and ask for a private channel.

## Good to know

- Paperclip's newer interface doesn't list plugin pages in the side menu. That is why Clipville opens from the button at the top. The direct address is `/<COMPANY PREFIX>/clipville`.
- New agents show up in the general room, with a notice for whoever can configure the office.
- Personal AI connections are only visible to their owner in Paperclip. Everyone else still sees the usage card, with the name you gave the account.
- On Windows, a browser window that is minimized or fully covered counts as hidden, and that person's face turns gray.
- Some things from the original Habblaud don't apply here and are hidden: the terminal, the Claude Code session history and the demo mode.
- Every call to Paperclip has a time limit, so a button never stays stuck: 25 seconds to read, 45 to send, 5 minutes to upload a file.

## Development

| Folder | What is in it |
| --- | --- |
| `habblaud/` | Our own files for the screen. `adapter.ts` is the bridge between the office and Paperclip |
| `patches/` | What we change in Habblaud 1.0.3 |
| `plugin/` | The Paperclip plugin: manifest, background worker and the button at the top |
| `meter/` | The optional external meter |
| `build.sh` | Downloads Habblaud, applies the patch, runs the tests and builds everything in a container |

The build accepts these variables:

| Variable | Default | What it is |
| --- | --- | --- |
| `CV_WORKDIR` | `/root/clipville` | Working folder. The result goes to `out`, inside it |
| `CV_PAPERCLIP_MODULES` | `/home/paperclip/.paperclip/cli/current/node_modules` | Paperclip's `node_modules`, which has the plugin SDK |
| `CV_IMAGE` | `habblaud:local` | Docker image with Node 24. `node:24-alpine` works |
| `CV_HABBLAUD_REPO` | GitHub, or `/opt/habblaud` if it exists | Where Habblaud comes from |
| `CV_DEST` | `/opt/clipville` | Where it is published |
| `CV_SO_MONTAR` | empty | `1` builds without publishing ("só montar" is "build only") |

Package install scripts don't run during the build. The code comments are in Brazilian Portuguese, and issues and pull requests are welcome in English or Portuguese.
