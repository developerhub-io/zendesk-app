# DeveloperHub Docs for Zendesk: setup guide

This app adds a **DeveloperHub Docs** panel to the right-hand sidebar of every
Zendesk ticket. Agents type a query, see matching pages from your published
documentation, and click **Insert link** to drop a link to that page straight
into their reply.

Setup takes about ten minutes and is done once, by a Zendesk administrator.

---

## Before you start

You will need:

* **A Zendesk administrator account.** Only administrators can install apps.
* **A DeveloperHub project with published documentation.** The app searches
  published content only. Drafts and unpublished versions never appear.
* **A DeveloperHub plan that includes the search API.** If you are not sure,
  contact support@developerhub.io before you begin.

---

## Step 1: Create a DeveloperHub API key

The app uses an API key to search your documentation. The key also decides
*which* project is searched, so create it in the project whose docs your agents
should see.

1. Sign in to DeveloperHub and open the project you want agents to search.
2. Go to **Project settings**, then **API keys**.
3. Select **Create key**.
4. Give it a name that makes its purpose obvious, for example `Zendesk app`.
5. Under permissions, enable **Search** > **Query the search API**.

   Enable nothing else. This key only ever needs to read search results, and a
   key limited to search cannot change or read anything else in your project.
6. Save the key, then copy it. Keep it somewhere safe until Step 3.

> **One project per installation.** The app searches a single project, and the
> key decides which one. To cover several projects, install the app once per
> project, each with its own key. Step 2 covers this.

---

## Step 2: Install the app in Zendesk

1. In Zendesk, open **Admin Center**.
2. Go to **Apps and integrations** > **Apps** > **Zendesk Support apps**.
3. Select **Marketplace** and search for **DeveloperHub Docs**.
4. Open the listing and select **Install**.
5. Choose the Zendesk account to install it into, if you are prompted.

Zendesk takes you to the settings form as soon as the install finishes. Continue
to Step 3.

> **Installing more than once.** The app searches one DeveloperHub project per
> installation. If your agents support several products with separate
> documentation, install the app once per project and give each installation its
> own API key. Name each one clearly, since agents see all of them in the
> sidebar.

---

## Step 3: Configure the app

Zendesk shows the settings form immediately after installing. You can return to it
later from **Admin Center** > **Apps and integrations** > **Apps** > **Zendesk
Support apps**, then the app's **Settings**.

| Setting | What to enter |
| --- | --- |
| **DeveloperHub API key** | The key you copied in Step 1. |
| **Documentation version** | `latest` searches your default published version and suits most teams. Enter a version slug such as `v2` to pin agents to a specific version. Leave the field blank to search every published version. |
| **Link format** | `Rich link` inserts a clickable hyperlink and is the right choice for almost everyone. Choose `Markdown link` if your agents write replies in Markdown, or `Plain URL` to insert the bare web address. |

You can also restrict the app to specific agent groups or roles on this screen,
under **Enable role restrictions** and **Enable group restrictions**.

Select **Install** (or **Update**) to save.

---

## Step 4: Use it

1. Open any ticket in Zendesk Support.
2. Find the **DeveloperHub Docs** panel in the right-hand sidebar. You may need
   to scroll down, or expand the panel if your agents have other apps installed.
3. Type at least two characters. Results appear as you type.
4. From here:
   * Select a **result title** to open that page in a new browser tab and check
     it before sending.
   * Select **Insert link** to add a link to the end of the reply you are
     writing.

Insert adds the link to the end of the current reply, so write your message
first and then add links, or move the link afterwards if you need it mid
sentence.

---

## Troubleshooting

**"DeveloperHub rejected the API key."**
The key is wrong, has been revoked, or lacks the search permission. Recreate it
following Step 1, making sure **Query the search API** is enabled, then paste
the new key into the app settings.

**"The search API is not available on this project's plan."**
Your DeveloperHub plan does not include API search. Contact
support@developerhub.io to discuss enabling it.

**"No matching pages found" for something you know is documented.**
Check the **Documentation version** setting. If it is pinned to a version that
does not contain the page, the page cannot appear. Setting it to `latest`, or
leaving it blank to search all versions, will confirm this quickly. Also check
that the page is published, since drafts are never searched.

**"Could not add the link. Open a reply on this ticket, then try again."**
Zendesk only accepts inserted content when a reply is open. Select the comment
box on the ticket, then use **Insert link** again.

**"Too many searches in a short time."**
The search API allows a high but finite number of requests per hour across your
whole account. Wait a minute and try again. If this happens regularly, contact
DeveloperHub.

**The panel is blank or shows nothing at all.**
Reload the ticket. If it is still blank, confirm in Admin Center that the app is
installed and that your role and group are not excluded by a role or group
restriction.

---

## Security and privacy notes

* The API key is stored by Zendesk as a **secure setting**. Searches are sent
  through Zendesk's servers, which add the key on the way through. The key is
  never sent to the agent's browser and cannot be read from it, including from
  browser developer tools.
* The key grants search access only. It cannot read, change, or publish your
  documentation.
* Ticket content is never sent to DeveloperHub. Only what an agent types into
  the search box leaves Zendesk.
* Revoking the key in DeveloperHub disables the app immediately.

---

## Getting help

Contact support@developerhub.io and mention the Zendesk app, your DeveloperHub
project name, and any message shown in the sidebar panel.
