# How it works

[Docs](README.md) &middot; [Português](pt-BR/how-it-works.md)

Paperclip is the company. Clipville is the office where you see it. This page explains both, starting from zero.

## The short version

- **Paperclip** is an open source app you install on your computer or on a server. In it you create AI agents, give each one a job, and hand them tasks. It wakes the right agent at the right time, keeps the history, controls the spending and asks for your approval.
- **Clipville** is a plugin for Paperclip. It draws that same company as an office and lets you work from the map: answer, approve, chat, ask for something new.
- **The agents** are programs such as Claude Code and Codex. They use your own subscription or API key.

## The same company on two screens

<table>
  <tr>
    <td width="50%" valign="top"><img src="images/en/paperclip-org.png" alt="The org chart in Paperclip, with ten agents"><br><strong>In Paperclip:</strong> who reports to whom, and the model each agent uses.</td>
    <td width="50%" valign="top"><img src="images/en/office.png" alt="The same ten agents in the Clipville office"><br><strong>In Clipville:</strong> the same ten agents, at their desks.</td>
  </tr>
</table>

## Piece by piece

| Piece | What it is in Paperclip | How it looks in the office |
| --- | --- | --- |
| **Organization** | The company: its goal, its agents and its tasks. One Paperclip can hold several | The building |
| **Agent** | An AI worker: a job, instructions, a model and a boss | A character with a desk |
| **Task** | A piece of work with a number, such as PIX-37, and one owner at a time | The label over the character: "Working on PIX-37" |
| **Step** | A task that one agent creates for another, under yours | `PIX-38 [@PIX-37]`: PIX-38 is a step of your request PIX-37 |
| **Run** | A short stretch of work. The agent wakes up, works, writes the result and stops | The character sits down and types |
| **Question or approval** | The agent needs a person and stops there | The raised hand |
| **Budget** | A monthly limit of money per agent. At the limit, Paperclip pauses it. Work paid by a subscription counts as zero | The "Paused" sign |
| **Routine** | A task that Paperclip creates by itself on a schedule | One more task on the map |
| **AI connection** | The account that pays for the agent's work: a subscription or an API key | The colored badge next to the name |

## What happens when you ask for something

1. You write the request in Clipville. It becomes a **task** in Paperclip, assigned to your coordinator.
2. Paperclip **wakes the coordinator**. It reads the task and decides what is needed.
3. If something only you know is missing, it **asks you a question** and stops. The hand goes up.
4. You answer. That wakes the coordinator, which **splits the work** into steps: one for the writer, one for the designer, one for the reviewer.
5. Each step waits for the previous one. When a step is done, Paperclip **wakes the next agent by itself**.
6. When the reviewer says it is good, the coordinator **asks for your approval**, with the page attached.
7. You open the page and approve. The coordinator finishes, writes the answer and **closes the task**.

In short, Paperclip wakes everyone up and keeps the records, the agents do the work, and the decisions stay with you.

## Agents don't work all day

An agent is not a program that stays on. It sleeps until something wakes it up, works for a few minutes and goes back to sleep. What wakes it up:

- a task assigned to it;
- a comment or a message from you;
- the answer to a question or an approval;
- the end of the step it was waiting for;
- a schedule, if you set one.

So it is normal to see most of the office resting. A character that walks around, plays ping-pong or gets coffee has no work at the moment, and that costs nothing.

## What Clipville can and can't touch

- It opens inside Paperclip and uses the **sign-in of the person looking at it**. If you can't do something in Paperclip, you can't do it in Clipville either.
- It **stores two things**: the office layout and the characters. Both stay in Paperclip, and only the owner and the admins of the company can change them.
- Everything else, such as tasks, chats, approvals and costs, is **read from Paperclip** when you open the page. If you remove Clipville one day, your company goes on exactly as it was.

Creating agents, writing their instructions, budgets, permissions and connections stay in Paperclip. Clipville has a button that takes you there.

## Next

- [Install both](install.md)
- [Create your office](create-your-office.md)
- [What an agent remembers between tasks](sessions-and-external-agents.md)
- More about Paperclip in [its own documentation](https://docs.paperclip.ing): the [agents it can run](https://docs.paperclip.ing/reference/adapters/overview/), [costs and budgets](https://docs.paperclip.ing/guides/day-to-day/costs/) and [approvals](https://docs.paperclip.ing/guides/day-to-day/approvals/)
