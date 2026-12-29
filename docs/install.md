# Install

[Docs](README.md) &middot; [Português](pt-BR/install.md)

Clipville is a folder that Paperclip loads as a plugin. You build the folder once, tell Paperclip where it is, and a **Clipville** button shows up at the top of every Paperclip page.

- [What you need](#what-you-need)
- [On your computer](#on-your-computer)
- [On a server, for a team](#on-a-server-for-a-team)
- [Update](#update)
- [Remove](#remove)
- [If something goes wrong](#if-something-goes-wrong)

## What you need

| You need | What for |
| --- | --- |
| **Linux, macOS or Windows with WSL2** | Where Paperclip runs. We tested these steps on Linux |
| **Node.js 24.11 or newer** | Runs Paperclip |
| **Git and Docker** | Download and build Clipville. After the build, Docker is not used again |
| **An AI tool for the agents** | A Claude or ChatGPT subscription, or an API key. Paperclip asks for it on the first screens |
| **About 5 GB of free disk** | Paperclip takes more than 3 GB by itself |

Clipville 0.13.0 was tested with Paperclip 2026.1117.0 and 2026.1221.0.

## On your computer

**1. Install and start Paperclip.** Skip this if you already have it running.

```bash
umask 022
npx --yes paperclipai@latest install --yes
paperclipai onboard --yes
```

The first line matters on Ubuntu. Without it, the Paperclip installer stops and doesn't say why.

If the terminal answers `paperclipai: command not found`, look in the installer's output for a line that starts with `export PATH=`. Run that line and try again.

Leave this terminal open: Paperclip runs in it. In the browser, open `http://localhost:3100`. The first screens ask for the name of your organization, the AI account and your first agent. If port 3100 is busy, Paperclip uses the next one and says so in the terminal.

**2. Build Clipville.** Open another terminal:

```bash
git clone https://github.com/staux-dev/clipville.git
cd clipville
CV_SO_MONTAR=1 CV_IMAGE=node:24-alpine CV_WORKDIR="$HOME/.clipville" \
  CV_PAPERCLIP_MODULES="$HOME/.paperclip/cli/current/node_modules" bash build.sh
```

The build downloads Habblaud, applies our changes, runs the tests and leaves the plugin in `~/.clipville/out`. Keep that folder: Paperclip loads the office from there.

**3. Install the plugin.**

```bash
paperclipai plugin install "$HOME/.clipville/out" --local
```

The answer should be `Installed clipville v0.13.0 (ready)`. You can ignore the line about `pnpm dev`: it is for people who write plugins.

**4. Open the office.** Refresh Paperclip and click **Clipville**, at the top of the page:

<p align="center"><img src="images/en/paperclip-button.png" alt="The top of the Paperclip page, with the Clipville button on the right" width="720"></p>

Your agents are already there, all in one room. Next: [create your office](create-your-office.md).

## On a server, for a team

The steps are the same, with three differences.

**Start Paperclip with sign-in**, so that each person has an account:

```bash
paperclipai onboard --yes --bind lan --install-service
```

`--bind lan` makes it answer on the network and turns the sign-in on (`--bind tailnet` keeps it inside Tailscale). `--install-service` keeps it running after you close the terminal. The command prints an invite link that works once: open it to create the first administrator account. Before opening the server to the internet, read [Paperclip's own documentation](https://docs.paperclip.ing) about HTTPS.

**Sign in before installing the plugin**, because only an administrator can install one:

```bash
paperclipai auth login --instance-admin
paperclipai plugin install "$HOME/.clipville/out" --local
```

The first command gives you a link to approve in the browser.

**Invite the others** in Paperclip, under Settings, Members, Invites. Everyone who can open the company can open its office. Only the owner and the admins can change the rooms and the characters.

<details>
<summary><strong>Publishing to a folder that only root can change</strong></summary>
<br>

On a server, you may not want the agents' user to be able to change the plugin. Run the build as root, without `CV_SO_MONTAR`:

```bash
sudo CV_IMAGE=node:24-alpine CV_PAPERCLIP_MODULES=/path/to/paperclip/node_modules bash build.sh
paperclipai plugin install /opt/clipville --local
```

It goes to `/opt/clipville`, and the previous build stays in `/opt/clipville.anterior`. Every path can be changed: see the top of [`build.sh`](../build.sh).
</details>

## Update

With no agent running:

```bash
cd clipville && git pull
CV_SO_MONTAR=1 CV_IMAGE=node:24-alpine CV_WORKDIR="$HOME/.clipville" \
  CV_PAPERCLIP_MODULES="$HOME/.paperclip/cli/current/node_modules" bash build.sh
paperclipai plugin uninstall clipville
paperclipai plugin install "$HOME/.clipville/out" --local
```

Your rooms and characters stay, because the uninstall only deletes them when you add `--force`. Don't use `plugin upgrade`: Paperclip 2026.1117.0 refuses an update that asks for a new permission and turns the plugin off.

## Remove

```bash
paperclipai plugin uninstall clipville
```

Paperclip, your agents and your tasks stay as they were. Add `--force` to delete the rooms and the characters too. Then you can delete the `clipville` and `~/.clipville` folders.

## If something goes wrong

| What you see | Why | What to do |
| --- | --- | --- |
| No **Clipville** button | The page is old, or the plugin didn't start | Refresh. Then run `paperclipai plugin list`: Clipville must be `ready` |
| `API error 403: User access required` | Your Paperclip has sign-in, and the terminal is not signed in | `paperclipai auth login --instance-admin` |
| The build stops at `@paperclipai/plugin-sdk` | The build didn't find Paperclip's folder | Point `CV_PAPERCLIP_MODULES` to the `node_modules` of your Paperclip |
| `permission denied` when Docker starts | Your user can't use Docker | Add yourself to the `docker` group and sign in again |
| The Paperclip installer stops without a message | On Ubuntu, new files can be changed by the group, and Paperclip doesn't accept that | Run `umask 022` and install again |
| The plugin went to the wrong Paperclip | You have more than one on the machine | Add `--api-base http://localhost:3101`, with the port of the right one |
| A new agent shows up as **Paused** | Paperclip is still checking its AI account | Open the agent in Paperclip, **Harness / Runtime**, and click **Run test** |
| The plan usage card has no numbers | No agent has run on that account yet | Wait for the first run, or turn on the [usage meter](reference.md#usage-meter) |
| You don't see a question a colleague mentions | The question belongs to whoever asked for the task | Nothing is wrong. You see the agent as "Waiting for" that person |

Still stuck? `paperclipai doctor` checks Paperclip, and `paperclipai plugin logs clipville` shows what the plugin said. If that doesn't help, [open an issue](https://github.com/staux-dev/clipville/issues) with both answers. Take out names, keys and addresses first.
