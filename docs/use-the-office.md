# Use the office

[Docs](README.md) &middot; [Português](pt-BR/use-the-office.md)

Everything on the screen, in the order you will need it. Inside Clipville, the `?` key opens a shorter version of this page.

- [What each character is doing](#what-each-character-is-doing)
- [The top bar](#the-top-bar)
- [Answer and approve](#answer-and-approve)
- [Chat and hand out work](#chat-and-hand-out-work)
- [The message center](#the-message-center)
- [My day and the timelapse](#my-day-and-the-timelapse)
- [Change the office](#change-the-office)
- [On the phone](#on-the-phone)
- [Shortcuts](#shortcuts)

## What each character is doing

| On the map | What it means | What you do |
| --- | --- | --- |
| Sitting and typing | It is running a task. The label says which one | Nothing |
| Raised hand | It asked a question or needs an approval, and stopped | Click it and answer |
| Walking, playing, having coffee | No work at the moment. It costs nothing | Nothing, or give it something to do |
| Red warning | The last run failed | Click it to read the reason |
| "Paused" | Someone paused it in Paperclip, the budget ran out, or its account wasn't tested yet | Solve it in Paperclip |

A label such as `PIX-38 [@PIX-37]` reads "task 38, which is a step of your request 37".

The colored square next to the name tells which AI account that agent uses.

## The top bar

<p align="center"><img src="images/en/topbar.png" alt="The top bar, with each item numbered from 1 to 16" width="765"></p>

| No. | What it is | No. | What it is |
| --- | --- | --- | --- |
| **1** | List of rooms and agents | **9** | My day |
| **2** | Agents in the office | **10** | New agent (opens Paperclip) |
| **3** | Working now | **11** | Timelapse |
| **4** | New replies: opens the message center | **12** | Activity and social life |
| **5** | Waiting for you: takes you to the next raised hand | **13** | Settings and Configure office |
| **6** | Plan usage: the 5-hour window and the week | **14** | Help |
| **7** | New task | **15** | Who has Clipville open now |
| **8** | See the whole building, zoom out, zoom in | **16** | Back to Paperclip |

## Answer and approve

Click the character with the raised hand, or press `P`. The card opens in the panel on the right.

<p align="center"><img src="images/en/story-4-page.png" alt="The page of the request, open in a window over the office" width="720"></p>

- **Question.** Pick an option or write your own answer. "Skip" tells the agent to go on without it.
- **Approval.** If the request comes with a page, click **View the page** first. The page opens in a locked window, exactly as it will go live but with its buttons turned off. Only then the **Approve** button lights up.
- **Request changes.** Write what is missing. Your text becomes a comment on the task, and the agent redoes the work.

The decision is recorded in Paperclip in your name. You only get the cards of what you asked for: when the request belongs to someone else, you see "Waiting for" and the person's name.

## Chat and hand out work

<p align="center"><img src="images/en/chat.png" alt="The chat window with the coordinator" width="720"></p>

Open an agent and click **Chat**, or press `T`. The window has two uses, and the difference matters:

- **Chat** is for asking. "What is everyone working on?", "Why did you choose this photo?"
- **New task** is for ordering. It creates a task in Paperclip, with a number, a status and a result.

You can attach up to 10 files of 10 MB each, drag them in or paste a screenshot. While the agent works, three dots move where the answer will appear. Above the messages, the window lists your open requests with that agent and who is working on each step.

Each message wakes the agent and uses its account. And one warning: in Paperclip, whoever can open the chat's task can read the conversation, so keep private subjects out of it.

## The message center

<p align="center"><img src="images/en/step-5.png" alt="The message center, with the new replies on the left and the conversation on the right" width="720"></p>

The number on item 4 counts the replies you haven't read. Click it and each one shows who replied, how it starts and where the request stands: completed, working now, waiting for you. Opening a reply marks it as read. **Mark as read** does it without opening. Nothing is deleted.

## My day and the timelapse

<p align="center"><img src="images/en/my-day-full.png" alt="The My day panel, with the hours of work and the time waiting for a person" width="720"></p>

**My day** (`M`) shows where the time went: how long the agents worked, how long they waited for a person, runs, errors, tokens and cost, by hour, by room and by account. "Actually charged" is real money. "At API prices" is what the same work would cost without a subscription.

**Timelapse** (`L`) replays any of the last days on the map, from 60 to 600 times faster. While it plays, answering and sending are turned off, because the office on the screen is from another time.

Both are built from Paperclip's history, which gives them the last 1,000 runs, up to 30 days.

## Change the office

Settings, **Configure office** opens the rooms, the agents, the AI accounts, the people and a tab to export and import everything. To rename a room, right-click it on the map. To change a character, click the pencil next to the agent's name.

Only the owner and the admins of the company can change these things, and the change shows up for everyone. The step by step is in [Create your office](create-your-office.md#7-set-up-the-rooms).

In Settings, each person chooses their own language (English or Portuguese), sounds, notifications and theme. By default the office follows the clock, and it dresses up by itself for Halloween in October and for Christmas from November.

<p align="center"><img src="images/en/christmas.png" alt="The office at night, decorated for Christmas" width="720"></p>

## On the phone

<p align="center">
  <img src="images/en/phone-map.png" alt="The office on a phone" width="240">
  <img src="images/en/phone-list.png" alt="The list of agents on a phone" width="240">
  <img src="images/en/phone-approval.png" alt="An approval on a phone" width="240">
</p>

Open the same address in the phone's browser. Answering, approving, chatting and creating tasks all work there. The phone has to reach your Paperclip, so it needs to be on a server or on the same network.

## Shortcuts

| Key | What it does | Key | What it does |
| --- | --- | --- | --- |
| `N` | New task | `/` | Search for an agent, room or account |
| `P` | Next request to answer | `F` | Follow the selected agent |
| `T` | Chat with the selected agent | `[` | Show or hide the list |
| `M` | My day | `]` | Show or hide the activity |
| `L` | Timelapse | `O` or `0` | See the whole building |
| `Esc` | Close what is open | `?` | Help |

The arrows (or `W` `A` `S` `D`) move the camera, and `+` and `-` zoom.
