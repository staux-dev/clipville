# Sessions and external agents

[Docs](README.md) &middot; [Português](pt-BR/sessions-and-external-agents.md)

What an agent remembers from one run to the next, what it doesn't carry from one task to another, and how to bring in an agent you already use outside Paperclip.

- [Run and session](#run-and-session)
- [On the same task, it picks up where it stopped](#on-the-same-task-it-picks-up-where-it-stopped)
- [Another task is another conversation](#another-task-is-another-conversation)
- [External agents](#external-agents)
- [In the office](#in-the-office)

## Run and session

- A **run** is each time the agent wakes up, works and stops.
- A **session** is its conversation with the AI: what it has read, tried and answered so far.

The run ends, but the session is kept. With programs that can resume a conversation, such as Claude Code, Codex and Hermes, Paperclip keeps one session **for each agent on each task**.

## On the same task, it picks up where it stopped

An example. The writer finishes the text for PIX-37 and stops. Two hours later you comment: "make the second paragraph shorter". Paperclip wakes the writer, finds the PIX-37 session and resumes it. The writer still knows what it wrote and why.

Sometimes Paperclip opens a new session on the same task. The most common cases:

- the task was just assigned to the agent, even if it has worked on it before;
- the agent was called in to give an approval;
- its instructions, model or other settings changed;
- the session got too long, in some programs;
- someone used **Reset Sessions**, in the agent's menu in Paperclip.

Even then it doesn't start from zero. Paperclip hands it a summary of what is on record in the task, with recent comments, decisions and documents. The summary has a size limit, and the agent can open the task to read the rest. What gets lost is whatever stayed in the old conversation and nobody wrote in the task.

## Another task is another conversation

The PIX-37 session doesn't go to PIX-52, even when the agent is the same. Here is what reaches the new task:

| Gets there | Doesn't get there by itself |
| --- | --- |
| The agent's instructions and skills | What it read and tried on the other task |
| The text, comments and attachments of the new task | What you explained only in the other task's comments |
| A summary of the larger task, when the new one is a step of it | What you agreed with it in the chat window |

The history of PIX-37 stays in Paperclip. The agent can look it up, if it has access and knows it needs to. So write each thing in the right place:

- **Always true, for one agent:** in [its instructions](create-your-office.md#4-write-what-each-one-does).
- **Always true, for everyone:** in a skill that all of them use, like the coffee shop's [house rules](../examples/coffee-shop/skills/house-rules/SKILL.md).
- **True for this request:** in the text of the task. If it depends on another one, give the number: "use the text approved in PIX-37".

## External agents

An external agent already exists outside Paperclip, with its own tools and its own memory. Paperclip hands over the task, follows it and keeps the result. The work happens on the other side.

To bring one in, open **Agents**, **New agent**, **Invite external agent** in Paperclip. The list depends on the version and on what the administrator turned on.

| | Grok Bot | Hermes |
| --- | --- | --- |
| **Where it runs** | In Grok, with the apps the bot already uses | On the Paperclip machine or on another server |
| **What it needs** | A Paperclip with sign-in and a public HTTPS address. The administrator turns on **Grok Bot** in the settings, because it is off by default | On the same machine, Hermes installed. On another server, the Hermes API turned on, with its address and key |
| **How it connects** | Paperclip shows the steps: authorize the bot with a code, create a routine in Grok and test the connection | With the invitation, you send Hermes the text Paperclip generates and approve its request to join. On the same machine, you can also create an agent of the Hermes type |
| **What it remembers** | The bot keeps its own context in Grok, and Grok takes care of that | By default, one session per task. Hermes's own memory still applies across them |

Three things to watch with Grok Bot:

- **Its spending doesn't show up in Paperclip.** The agent's budget won't hold it back, so keep an eye on it in Grok.
- **The connection covers the whole Grok account.** It doesn't separate one bot from another inside the same account.
- **Stopping it in Paperclip cuts its access to the task**, but the bot may keep working on the other side. Check in Grok.

Another agent, made by you or by another company, can join too, as long as it can receive a call and answer through the Paperclip API. In that case, memory between runs is up to that agent.

## In the office

An external agent gets a desk and a character like any other. Clipville shows what goes through Paperclip. If you ask for something directly in Grok or Hermes and it doesn't become a task, the character stays at rest.

## Next

- [Write good instructions](create-your-office.md#4-write-what-each-one-does)
- The Paperclip guides: [Grok Bot](https://github.com/paperclipai/paperclip/blob/master/doc/grok-bot-agent.md), [Hermes](https://github.com/paperclipai/paperclip/blob/master/packages/adapters/hermes/README.md) and [the other kinds of agent](https://docs.paperclip.ing/reference/adapters/overview/)

This page was checked against the Paperclip code in January 2027. In an older version, an option may have another name or not exist.
