# Example: the coffee shop

A first team, ready to import. It is the one from the story on the [main page](../../README.md): a coordinator, three specialists and a reviewer who launch a new coffee with a page, a newsletter and a banner.

| Agent | Job | Hands over |
| --- | --- | --- |
| **Ada** | Coordinator: receives the request, splits the work, asks for your approval | The result |
| **Theo** | Writer | `texts.md` |
| **Mia** | Designer | `banner.svg` |
| **Leo** | Developer | `page.html` |
| **Nina** | Reviewer | APPROVED or BACK, with the list of what to fix |

The team hands over files and publishes nothing. You decide what to do with them.

[Em português](../cafeteria)

## Import it

You need Paperclip and Clipville [installed](../../docs/install.md).

**1. The company and the agents.** This creates a new company called Pixel Coffee and leaves your other companies alone:

```bash
paperclipai company import staux-dev/clipville/examples/coffee-shop --target new
```

**2. The AI account.** In Paperclip, open each agent, **Harness / Runtime**, choose the account and the model, and click **Run test**. Paperclip gives everyone a large model by default. Theo, Mia and Leo follow a recipe, so start them on a smaller one, which costs less.

**3. The rooms and the form.** Download [`office.json`](office.json). In Clipville, open Settings, **Configure office**, **Advanced**, click **Import**, pick the file and click **Save**.

Everyone gets a random character. To choose the faces, use the pencil next to each name.

## Try it

Click Ada, then **New campaign**. Fill in the form with a product of yours and send it. Theo is the first to sit down and work, and Ada raises her hand when the page is ready for you.

## Make it yours

- [`skills/house-rules/SKILL.md`](skills/house-rules/SKILL.md) is the page that everyone reads. Start there: put in how your company sounds and what it never promises.
- [`agents/`](agents) has one page of instructions per agent, all with the same six parts.
- After the import, edit both inside Paperclip. Changing the files here doesn't change your company.

The reasons behind this design are in [Create your office](../../docs/create-your-office.md).
