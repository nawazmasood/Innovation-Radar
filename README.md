# Innovation Radar — Automated Innovation Discovery & Gmail Newsletter

**Innovation Radar** is a simple, single-file Python Streamlit application that automatically discovers recent innovations, technologies, and research across 16 industries from free public RSS feeds and webpages, compiles an executive HTML newsletter, and sends individual private emails to your subscribers using Gmail SMTP.

No databases, no paid APIs, no CrewAI, and no API keys required.

---

## Project Files

- `app.py` — Complete Streamlit interface, robots.txt-aware discovery engine, deduplication, rule-based 10-field innovation analysis, HTML newsletter generator, and Gmail SMTP sender.
- `requirements.txt` — All required Python libraries.
- `README.md` — Setup, Gmail App Password, and usage guide.

---

## 1. How to Install Python Dependencies

Make sure **Python 3.10 or newer** is installed, then open a terminal inside this folder and run:

```bash
python -m venv .venv
```

Activate the virtual environment:

- **Windows (PowerShell):**
  ```powershell
  .venv\Scripts\Activate.ps1
  ```
- **macOS / Linux:**
  ```bash
  source .venv/bin/activate
  ```

Install the required packages:

```bash
pip install -r requirements.txt
```

---

## 2. How to Create a Gmail App Password

Standard Gmail passwords are rejected by Google SMTP. You must use a **16-character Gmail App Password**:

1. Sign in to your Google Account at [myaccount.google.com](https://myaccount.google.com).
2. Open **Security** in the left navigation.
3. Make sure **2-Step Verification** is turned **ON**.
4. After enabling 2-Step Verification, visit [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) (or search "App passwords" in your Google Account settings).
5. Enter a label such as `Innovation Radar` and click **Create**.
6. Copy the generated 16-character password (spaces are removed automatically by the app).

> **Privacy note:** Your Gmail address and App Password are held only in Streamlit session memory while the app is running. They are never saved to disk or hardcoded in the code.

---

## 3. How to Run the Application

From the same terminal with your virtual environment activated, run:

```bash
streamlit run app.py
```

Your browser will automatically open `http://localhost:8501`.

---

## 4. How to Enter Subscribers

1. In the **Subscribers** panel in the left sidebar (or Step 1 section), paste one or more email addresses into the text area.
2. You can separate addresses with **commas**, **new lines**, or **semicolons**.
3. The app automatically:
   - Normalizes whitespace and casing.
   - Validates each email format.
   - Removes duplicate addresses.
   - Shows the total valid subscriber count and flags any invalid entries.
4. Edit the text area at any time during the session to add or remove subscribers. No database is used.

---

## 5. How to Fetch Innovations

1. Click **Fetch Innovations**.
2. Innovation Radar politely queries 15 publicly accessible sources (Hacker News, GitHub Trending, Product Hunt, MIT Technology Review, IEEE Spectrum, ScienceDaily, Phys.org, arXiv, TechCrunch, Interesting Engineering, Electrek, CleanTechnica, AgFunderNews, Future Farming, and Construction Dive).
3. It checks `robots.txt` for HTML page fetches, respects timeouts and rate limits, and isolates per-source failures so one unreachable site never stops discovery.
4. Articles are deduplicated, filtered for quality, categorized across 16 industries, ranked by recency, source credibility, and technical specificity, and the top 10–15 are selected.
5. Each innovation is presented with its source link, publication date, industry, and structured rule-based breakdown drawn strictly from the fetched source evidence.

---

## 6. How to Preview and Send the Newsletter

1. Open the **Newsletter Preview** tab to inspect the complete HTML email before sending.
2. You can also download the HTML file for archiving if desired.
3. Confirm your **Gmail address**, **Gmail App Password**, and **valid recipient count**.
4. Click **Send Newsletter** (kept separate from fetching so you always review first).
5. The app connects to `smtp.gmail.com` on port `587` using `STARTTLS`, sends an **individual email to each subscriber** so addresses remain private, displays a live progress bar, and finishes with a clear delivery report showing succeeded and failed recipients.
6. Duplicate sends of the same newsletter edition to the same recipient list are blocked automatically during the same session.

---

## Notes on Analysis & Data Integrity

- Innovation Radar does **not** use any LLM or paid API. Summaries and 10-field breakdowns are built transparently from the fetched article metadata and extracted source text using deterministic rules.
- When a source feed omits specific technical details, the breakdown states that transparently rather than inventing facts.
- Always check the original source link for the full primary report before publishing.
