"""
Innovation Radar — Automated Innovation Discovery & Gmail Newsletter
---------------------------------------------------------------------
A single-file Streamlit application that discovers recent innovations across
16 industries using free public RSS feeds and webpages, compiles an HTML
newsletter using deterministic rule-based analysis (no LLM, no paid APIs,
no database), and sends private individual emails via Gmail SMTP.

Run with:
    streamlit run app.py
"""

from __future__ import annotations

import difflib
import hashlib
import html
import re
import smtplib
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Any
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse
from urllib.robotparser import RobotFileParser

import feedparser
import requests
import streamlit as st
import trafilatura
from bs4 import BeautifulSoup
from email.utils import parsedate_to_datetime

# ---------------------------------------------------------------------------
# Configuration & Constants
# ---------------------------------------------------------------------------

APP_TITLE = "Innovation Radar"
APP_TAGLINE = "Automated multi-industry innovation discovery & Gmail newsletter dispatch."
USER_AGENT = (
    "InnovationRadarBot/1.0 (+https://example.org/innovation-radar; "
    "polite RSS reader; respects robots.txt)"
)
REQUEST_TIMEOUT = 10
MAX_ITEMS_PER_SOURCE = 12
TARGET_MIN_INNOVATIONS = 10
TARGET_MAX_INNOVATIONS = 15
MAX_WORKERS = 6
MIN_HOST_INTERVAL_SEC = 0.6

SMTP_HOST = "smtp.gmail.com"
SMTP_PORT = 587

EMAIL_REGEX = re.compile(
    r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@"
    r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
    r"(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$"
)

TRACKING_QUERY_PARAMS = {
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
    "ref", "fbclid", "gclid", "mc_cid", "mc_eid", "source", "rss",
}

INDUSTRIES: list[str] = [
    "Artificial Intelligence and Software",
    "Electrical and Electronics Engineering",
    "Mechanical Engineering",
    "Civil Engineering and Construction",
    "Agriculture and AgriTech",
    "Robotics and Automation",
    "Renewable Energy",
    "Automotive and Electric Vehicles",
    "Aerospace",
    "Biotechnology",
    "Healthcare Technology",
    "Manufacturing",
    "Environmental Technology",
    "Material Science",
    "Telecommunications",
    "General Science and Emerging Technologies",
]

INDUSTRY_KEYWORDS: dict[str, list[str]] = {
    "Artificial Intelligence and Software": [
        "ai", "artificial intelligence", "machine learning", "llm", "neural network",
        "transformer", "deep learning", "software", "open source", "compiler",
        "algorithm", "agent", "foundation model", "rag", "code generation",
        "computer vision", "nlp", "diffusion", "inference", "gpu", "pytorch",
        "developer", "framework", "api", "cybersecurity", "encryption", "database",
        "rust", "python", "kubernetes", "edge ai", "reasoning model",
    ],
    "Electrical and Electronics Engineering": [
        "semiconductor", "chip", "transistor", "pcb", "circuit", "sensor",
        "microcontroller", "fpga", "asic", "photonics", "solid-state", "voltage",
        "power electronics", "inverter", "capacitor", "silicon carbide", "gan",
        "radar", "lidar", "rf", "amplifier", "oled", "led", "oscillator",
        "battery cell", "lithium", "electrolyte", "wafer", "lithography", "cmos",
    ],
    "Mechanical Engineering": [
        "actuator", "turbine", "gearbox", "bearing", "hydraulic", "pneumatic",
        "thermodynamic", "heat exchanger", "compressor", "engine", "pump",
        "vibration", "fluid dynamics", "cfd", "cad", "cam", "propulsion",
        "kinematic", "torque", "motor", "cooling", "heat pump", "flywheel",
    ],
    "Civil Engineering and Construction": [
        "construction", "concrete", "cement", "bridge", "tunnel", "skyscraper",
        "infrastructure", "structural", "timber", "mass timber", "modular",
        "prefab", "building", "excavator", "asphalt", "earthquake", "seismic",
        "highway", "water main", "dam", "bim", "smart city", "architecture",
        "housing", "jobsite", "contractor",
    ],
    "Agriculture and AgriTech": [
        "agriculture", "agritech", "farm", "farming", "crop", "soil", "irrigation",
        "precision ag", "tractor", "harvest", "greenhouse", "vertical farm",
        "fertilizer", "pesticide", "seed", "livestock", "dairy", "aquaculture",
        "agri", "drone spraying", "food tech", "nitrogen", "agronomy",
    ],
    "Robotics and Automation": [
        "robot", "robotics", "humanoid", "autonomous", "drone", "uav",
        "manipulator", "gripper", "cobot", "automation", "warehouse robot",
        "swarm", "quadruped", "exoskeleton", "slam", "ros", "servo",
        "self-driving", "path planning", "bionic arm",
    ],
    "Renewable Energy": [
        "solar", "photovoltaic", "perovskite", "wind turbine", "offshore wind",
        "renewable", "clean energy", "grid storage", "bess", "hydropower",
        "geothermal", "green hydrogen", "electrolyzer", "microgrid", "net zero",
        "nuclear fusion", "tokamak", "smr", "small modular reactor", "energy storage",
        "grid", "decarboniz", "clean power", "tidal",
    ],
    "Automotive and Electric Vehicles": [
        "electric vehicle", "ev", "tesla", "rivian", "byd", "lucid", "charging",
        "supercharger", "megawatt charging", "solid-state battery", "hybrid",
        "automotive", "vehicle", "autonomous driving", "adas", "tire", "chassis",
        "e-bike", "electric truck", "electric bus", "drivetrain", "kwh", "range",
    ],
    "Aerospace": [
        "aerospace", "rocket", "spacecraft", "satellite", "orbit", "launch",
        "spacex", "nasa", "esa", "starship", "aviation", "aircraft", "evtol",
        "supersonic", "hypersonic", "jet engine", "avionics", "lunar", "mars",
        "telescope", "cubesat", "propellant", "drone taxi", "flight",
    ],
    "Biotechnology": [
        "biotech", "crispr", "gene editing", "mrna", "protein", "enzyme",
        "synthetic biology", "genome", "dna", "rna", "cell therapy", "biofuel",
        "microbiome", "fermentation", "stem cell", "antibody", "bioprinting",
        "lab-grown", "sequencing", "biologics", "bioreactor", "plasmid",
    ],
    "Healthcare Technology": [
        "medical", "healthcare", "health tech", "clinical", "diagnostic",
        "imaging", "mri", "wearable", "implant", "prosthetic", "telemedicine",
        "surgery", "surgical", "cancer", "vaccine", "therapy", "drug discovery",
        "antibiotic", "neural interface", "bci", "patient", "hospital", "fda",
        "glucose", "ecg", "alzheimer", "cardiac",
    ],
    "Manufacturing": [
        "manufacturing", "3d printing", "additive manufacturing", "cnc",
        "factory", "industrial", "supply chain", "semiconductor fab", "foundry",
        "welding", "molding", "injection", "tooling", "quality inspection",
        "digital twin", "smart factory", "assembly line", "machining", "stamping",
        "metallurgy", "powder bed",
    ],
    "Environmental Technology": [
        "carbon capture", "dac", "climate", "emissions", "recycling", "plastic",
        "water treatment", "desalination", "air quality", "pollution", "methane",
        "biodegradable", "wastewater", "remediation", "biodiversity",
        "circular economy", "compost", "pfas", "sustainability", "green chemistry",
    ],
    "Material Science": [
        "material", "graphene", "alloy", "polymer", "composite", "ceramic",
        "superconductor", "metamaterial", "nanomaterial", "nanotube", "aerogel",
        "titanium", "carbon fiber", "membrane", "catalyst", "crystal",
        "coatings", "piezoelectric", "elastomer", "self-healing", "quantum dot",
        "2d material", "mxene", "hydrogel",
    ],
    "Telecommunications": [
        "5g", "6g", "telecom", "wireless", "wifi", "wi-fi", "fiber optic",
        "satellite internet", "starlink", "antenna", "spectrum", "bandwidth",
        "optical network", "modem", "bluetooth", "uwb", "lora", "cellular",
        "base station", "broadband", "quantum communication", "terahertz",
    ],
    "General Science and Emerging Technologies": [
        "quantum", "qubit", "physics", "chemistry", "discovery", "breakthrough",
        "research", "study", "experiment", "laser", "optics", "astronomy",
        "planet", "particle", "supercomputing", "science", "technology",
        "invention", "prototype", "novel", "arxiv",
    ],
}

LOW_QUALITY_KEYWORDS = [
    "giveaway", "coupon", "discount", "promo code", "black friday",
    "cyber monday", "sponsored", "advertisement", "podcast episode",
    "subscribe now", "buy now", "best deals", "job posting", "hiring:",
    "we're hiring", "ask hn:", "who is hiring", "show hn: my resume",
]

TECHNICAL_SIGNALS = [
    "breakthrough", "prototype", "study", "research", "paper", "patent",
    "open-source", "open source", "algorithm", "architecture", "efficiency",
    "battery", "solar", "robot", "chip", "sensor", "quantum", "crispr",
    "material", "model", "system", "device", "method", "clinical",
    "demonstrated", "achieved", "reduced", "increased", "developed",
    "engineered", "designed", "published", "launched", "released", "first",
    "novel", "autonomous", "solid-state", "perovskite", "carbon", "wireless",
]

LOW_SIGNAL_HINTS = ["opinion", "rumor", "leak", "earnings", "stock price", "quarterly results"]


@dataclass
class SourceConfig:
    name: str
    kind: str  # "rss" | "hn_api" | "github_trending"
    url: str
    credibility: float  # 0.5 - 1.0
    default_industry: str
    homepage: str


SOURCES: list[SourceConfig] = [
    SourceConfig(
        name="MIT Technology Review",
        kind="rss",
        url="https://www.technologyreview.com/feed/",
        credibility=0.96,
        default_industry="General Science and Emerging Technologies",
        homepage="https://www.technologyreview.com",
    ),
    SourceConfig(
        name="IEEE Spectrum",
        kind="rss",
        url="https://spectrum.ieee.org/feeds/feed.rss",
        credibility=0.96,
        default_industry="Electrical and Electronics Engineering",
        homepage="https://spectrum.ieee.org",
    ),
    SourceConfig(
        name="arXiv (CS & Physics)",
        kind="rss",
        url="https://export.arxiv.org/api/query?search_query=cat:cs.AI+OR+cat:cs.RO+OR+cat:physics.app-ph&sortBy=submittedDate&sortOrder=descending&max_results=12",
        credibility=0.95,
        default_industry="General Science and Emerging Technologies",
        homepage="https://arxiv.org",
    ),
    SourceConfig(
        name="ScienceDaily",
        kind="rss",
        url="https://www.sciencedaily.com/rss/all.xml",
        credibility=0.92,
        default_industry="General Science and Emerging Technologies",
        homepage="https://www.sciencedaily.com",
    ),
    SourceConfig(
        name="Phys.org",
        kind="rss",
        url="https://phys.org/rss-feed/",
        credibility=0.92,
        default_industry="General Science and Emerging Technologies",
        homepage="https://phys.org",
    ),
    SourceConfig(
        name="Interesting Engineering",
        kind="rss",
        url="https://interestingengineering.com/feed",
        credibility=0.84,
        default_industry="Mechanical Engineering",
        homepage="https://interestingengineering.com",
    ),
    SourceConfig(
        name="TechCrunch",
        kind="rss",
        url="https://techcrunch.com/feed/",
        credibility=0.84,
        default_industry="Artificial Intelligence and Software",
        homepage="https://techcrunch.com",
    ),
    SourceConfig(
        name="Electrek",
        kind="rss",
        url="https://electrek.co/feed/",
        credibility=0.83,
        default_industry="Automotive and Electric Vehicles",
        homepage="https://electrek.co",
    ),
    SourceConfig(
        name="CleanTechnica",
        kind="rss",
        url="https://cleantechnica.com/feed/",
        credibility=0.82,
        default_industry="Renewable Energy",
        homepage="https://cleantechnica.com",
    ),
    SourceConfig(
        name="AgFunderNews",
        kind="rss",
        url="https://agfundernews.com/feed",
        credibility=0.86,
        default_industry="Agriculture and AgriTech",
        homepage="https://agfundernews.com",
    ),
    SourceConfig(
        name="Future Farming",
        kind="rss",
        url="https://www.futurefarming.com/feed/",
        credibility=0.84,
        default_industry="Agriculture and AgriTech",
        homepage="https://www.futurefarming.com",
    ),
    SourceConfig(
        name="Construction Dive",
        kind="rss",
        url="https://www.constructiondive.com/feeds/news/",
        credibility=0.85,
        default_industry="Civil Engineering and Construction",
        homepage="https://www.constructiondive.com",
    ),
    SourceConfig(
        name="Product Hunt",
        kind="rss",
        url="https://www.producthunt.com/feed",
        credibility=0.76,
        default_industry="Artificial Intelligence and Software",
        homepage="https://www.producthunt.com",
    ),
    SourceConfig(
        name="Hacker News",
        kind="hn_api",
        url="https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=18",
        credibility=0.80,
        default_industry="Artificial Intelligence and Software",
        homepage="https://news.ycombinator.com",
    ),
    SourceConfig(
        name="GitHub Trending",
        kind="github_trending",
        url="https://github.com/trending?since=daily",
        credibility=0.82,
        default_industry="Artificial Intelligence and Software",
        homepage="https://github.com/trending",
    ),
]


@dataclass
class InnovationItem:
    title: str
    industry: str
    what_is_it: str
    problem_solved: str
    how_it_works: str
    what_makes_unique: str
    real_world_applications: str
    potential_impact: str
    source_name: str
    url: str
    published_at: datetime | None
    published_label: str
    raw_description: str
    evidence_note: str
    rank_score: float = 0.0
    extra_signals: dict[str, Any] = field(default_factory=dict)


# ---------------------------------------------------------------------------
# Polite Networking & robots.txt Support
# ---------------------------------------------------------------------------

_rate_lock = threading.Lock()
_last_host_hit: dict[str, float] = {}
_robots_cache: dict[str, RobotFileParser | None] = {}


def _respect_rate_limit(url: str) -> None:
    host = urlparse(url).netloc.lower()
    if not host:
        return
    with _rate_lock:
        now = time.monotonic()
        last = _last_host_hit.get(host, 0.0)
        wait = MIN_HOST_INTERVAL_SEC - (now - last)
        if wait > 0:
            time.sleep(wait)
        _last_host_hit[host] = time.monotonic()


def _is_allowed_by_robots(url: str, session: requests.Session) -> bool:
    """Checks robots.txt for HTML scraping endpoints; fails open only if unreachable."""
    parsed = urlparse(url)
    origin = f"{parsed.scheme}://{parsed.netloc}"
    with _rate_lock:
        if origin in _robots_cache:
            rp = _robots_cache[origin]
            return True if rp is None else rp.can_fetch(USER_AGENT, url)

    robots_url = urljoin(origin, "/robots.txt")
    rp = RobotFileParser()
    rp.set_url(robots_url)
    try:
        resp = session.get(robots_url, timeout=5)
        if resp.status_code == 200:
            rp.parse(resp.text.splitlines())
            with _rate_lock:
                _robots_cache[origin] = rp
            return rp.can_fetch(USER_AGENT, url)
        with _rate_lock:
            _robots_cache[origin] = None
        return True
    except requests.RequestException:
        with _rate_lock:
            _robots_cache[origin] = None
        return True


def _make_session() -> requests.Session:
    session = requests.Session()
    session.headers.update(
        {
            "User-Agent": USER_AGENT,
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, text/html;q=0.9, */*;q=0.5",
            "Accept-Language": "en-US,en;q=0.9",
        }
    )
    return session


# ---------------------------------------------------------------------------
# Text Cleaning, Date Parsing & Deduplication
# ---------------------------------------------------------------------------

def clean_text(raw: str | None) -> str:
    if not raw:
        return ""
    unescaped = html.unescape(raw)
    if "<" in unescaped and ">" in unescaped:
        unescaped = BeautifulSoup(unescaped, "html.parser").get_text(" ")
    text = re.sub(r"\s+", " ", unescaped).strip()
    # Strip trailing feed boilerplate
    text = re.sub(r"\s*(The post .* appeared first on .*|Read more\.?|Continue reading.*)$", "", text, flags=re.I)
    return text.strip()


def canonicalize_url(url: str) -> str:
    try:
        parsed = urlparse(url.strip())
        if parsed.scheme not in ("http", "https"):
            return ""
        clean_params = [
            (k, v) for k, v in parse_qsl(parsed.query, keep_blank_values=False)
            if k.lower() not in TRACKING_QUERY_PARAMS
        ]
        netloc = parsed.netloc.lower().removeprefix("www.")
        path = parsed.path.rstrip("/") or "/"
        return urlunparse((parsed.scheme, netloc, path, "", urlencode(clean_params), ""))
    except ValueError:
        return ""


def parse_date(entry: Any) -> datetime | None:
    for attr in ("published_parsed", "updated_parsed", "created_parsed"):
        val = entry.get(attr) if isinstance(entry, dict) else getattr(entry, attr, None)
        if val:
            try:
                return datetime(*val[:6], tzinfo=timezone.utc)
            except (TypeError, ValueError):
                pass
    for attr in ("published", "updated", "created"):
        val = entry.get(attr) if isinstance(entry, dict) else getattr(entry, attr, None)
        if isinstance(val, str) and val.strip():
            try:
                dt = parsedate_to_datetime(val)
                return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
            except (TypeError, ValueError):
                try:
                    dt = datetime.fromisoformat(val.replace("Z", "+00:00"))
                    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
                except ValueError:
                    pass
    return None


def format_date_label(dt: datetime | None) -> str:
    if dt is None:
        return "Date unavailable"
    return dt.astimezone(timezone.utc).strftime("%B %d, %Y")


def title_signature(title: str) -> str:
    return re.sub(r"[^a-z0-9\s]", "", title.lower()).strip()


def is_duplicate(candidate_title: str, candidate_url: str, seen_urls: set[str], seen_titles: list[str]) -> bool:
    canon = canonicalize_url(candidate_url)
    if canon and canon in seen_urls:
        return True
    sig = title_signature(candidate_title)
    if not sig:
        return True
    for existing in seen_titles:
        if sig == existing:
            return True
        if difflib.SequenceMatcher(None, sig, existing).ratio() >= 0.80:
            return True
    return False


# ---------------------------------------------------------------------------
# Industry Categorization & Rule-Based 10-Field Analysis
# ---------------------------------------------------------------------------

def categorize_industry(title: str, description: str, default_industry: str) -> str:
    text = f"{title} {description}".lower()
    best_industry = default_industry
    best_score = 0
    for industry, keywords in INDUSTRY_KEYWORDS.items():
        score = 0
        for kw in keywords:
            if len(kw) <= 3:
                if re.search(rf"\b{re.escape(kw)}\b", text):
                    score += 2 if kw in title.lower() else 1
            else:
                if kw in title.lower():
                    score += 3
                elif kw in text:
                    score += 1
        if score > best_score:
            best_score = score
            best_industry = industry
    return best_industry


def split_sentences(text: str) -> list[str]:
    if not text:
        return []
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9])", text)
    return [p.strip() for p in parts if len(p.strip()) >= 20]


def pick_sentence(sentences: list[str], patterns: list[str], fallback: str) -> str:
    for sentence in sentences:
        low = sentence.lower()
        if any(p in low for p in patterns):
            return sentence
    return fallback


def build_rule_based_analysis(
    title: str,
    description: str,
    industry: str,
    source_name: str,
    url: str,
    published_at: datetime | None,
    extra_signals: dict[str, Any],
) -> InnovationItem:
    """Builds a transparent, evidence-grounded 10-field innovation brief without any LLM."""
    cleaned_desc = clean_text(description)
    sentences = split_sentences(cleaned_desc)

    if cleaned_desc:
        what_is_it = sentences[0] if sentences else cleaned_desc[:320]
    else:
        what_is_it = (
            f"Reported by {source_name} under {industry}: \"{title}\". "
            "The public feed did not include an abstract; review the original source link for full details."
        )

    problem_solved = pick_sentence(
        sentences,
        ["problem", "challenge", "reduce", "shortage", "cost", "emission", "bottleneck",
         "address", "solve", "prevent", "disease", "waste", "limit", "barrier", "latency",
         "struggle", "delay", "risk", "vulnerability", "inefficien"],
        (
            f"No explicit problem statement was included in the {source_name} excerpt. "
            f"Based on the headline and {industry} focus, check the source article for the specific challenge addressed."
        ),
    )

    how_it_works = pick_sentence(
        sentences,
        ["using", "uses", "by combining", "works by", "method", "mechanism", "algorithm",
         "sensor", "architecture", "system", "model", "powered by", "built with",
         "technique", "fabricat", "design", "process", "train", "measure", "convert"],
        (
            "The public summary does not detail the underlying technical mechanism. "
            "Consult the original publication for methodology, architecture, or experimental setup."
        ),
    )

    what_makes_unique = pick_sentence(
        sentences,
        ["first", "novel", "new", "unlike", "breakthrough", "outperform", "faster",
         "cheaper", "record", "unprecedented", "without", "open-source", "open source",
         "alternative", "lighter", "smaller", "higher efficiency"],
        (
            f"Selected from {source_name} based on recency and technical keyword signals "
            f"within {industry}; verify novelty claims directly in the linked source."
        ),
    )

    real_world_applications = pick_sentence(
        sentences,
        ["could be used", "application", "deploy", "industry", "hospital", "factory",
         "farm", "grid", "vehicle", "aircraft", "commercial", "patients", "engineers",
         "developers", "builders", "cities", "infrastructure", "market"],
        (
            f"Potential deployment areas relate to {industry}. "
            "The source excerpt does not enumerate commercial rollouts; inspect the original report for pilot status."
        ),
    )

    potential_impact = pick_sentence(
        sentences,
        ["impact", "transform", "enable", "potential", "could", "expected", "future",
         "significant", "scale", "accelerate", "improve", "save", "cut", "advance"],
        (
            f"If validated at scale, this work may influence workflows and performance standards across {industry}. "
            "Long-term impact cannot be confirmed from the short feed summary alone."
        ),
    )

    evidence_bits = [f"Source: {source_name}"]
    if extra_signals.get("points"):
        evidence_bits.append(f"{extra_signals['points']} Hacker News points")
    if extra_signals.get("comments"):
        evidence_bits.append(f"{extra_signals['comments']} comments")
    if extra_signals.get("stars"):
        evidence_bits.append(f"{extra_signals['stars']} GitHub stars today")
    if published_at:
        evidence_bits.append(f"Published {format_date_label(published_at)}")
    evidence_note = " | ".join(evidence_bits)

    return InnovationItem(
        title=title.strip(),
        industry=industry,
        what_is_it=what_is_it,
        problem_solved=problem_solved,
        how_it_works=how_it_works,
        what_makes_unique=what_makes_unique,
        real_world_applications=real_world_applications,
        potential_impact=potential_impact,
        source_name=source_name,
        url=url,
        published_at=published_at,
        published_label=format_date_label(published_at),
        raw_description=cleaned_desc,
        evidence_note=evidence_note,
        extra_signals=extra_signals,
    )


def score_item(item: InnovationItem, source_credibility: float) -> float:
    """Ranks items by recency, source credibility, technical richness, and community signals."""
    score = source_credibility * 40.0

    # Recency (up to 30 points)
    if item.published_at:
        age_hours = max(0.0, (datetime.now(timezone.utc) - item.published_at).total_seconds() / 3600.0)
        if age_hours <= 24:
            score += 30.0
        elif age_hours <= 72:
            score += 24.0
        elif age_hours <= 168:
            score += 18.0
        elif age_hours <= 336:
            score += 10.0
        else:
            score += 4.0
    else:
        score += 10.0

    # Technical specificity (up to 20 points)
    text = f"{item.title} {item.raw_description}".lower()
    tech_hits = sum(1 for kw in TECHNICAL_SIGNALS if kw in text)
    score += min(20.0, tech_hits * 2.5)

    # Description completeness (up to 8 points)
    if len(item.raw_description) >= 180:
        score += 8.0
    elif len(item.raw_description) >= 80:
        score += 4.0

    # Supporting community evidence (up to 10 points)
    pts = int(item.extra_signals.get("points") or 0)
    stars = int(item.extra_signals.get("stars") or 0)
    if pts >= 200 or stars >= 400:
        score += 10.0
    elif pts >= 80 or stars >= 150:
        score += 6.0
    elif pts >= 30 or stars >= 50:
        score += 3.0

    # Slight penalty for opinion/rumor hints
    if any(hint in text for hint in LOW_SIGNAL_HINTS):
        score -= 8.0

    return round(score, 2)


# ---------------------------------------------------------------------------
# Source Fetchers
# ---------------------------------------------------------------------------

def _fetch_rss_source(source: SourceConfig, session: requests.Session) -> list[dict[str, Any]]:
    _respect_rate_limit(source.url)
    resp = session.get(source.url, timeout=REQUEST_TIMEOUT)
    resp.raise_for_status()
    parsed = feedparser.parse(resp.content)
    if not parsed.entries:
        raise ValueError("Feed returned zero entries.")
    items: list[dict[str, Any]] = []
    for entry in parsed.entries[:MAX_ITEMS_PER_SOURCE]:
        title = clean_text(entry.get("title", ""))
        link = str(entry.get("link", "")).strip()
        if not title or not link or not link.startswith(("http://", "https://")):
            continue
        raw_desc = entry.get("summary") or entry.get("description") or ""
        if not raw_desc and entry.get("content"):
            try:
                raw_desc = entry["content"][0].get("value", "")
            except (IndexError, AttributeError, TypeError):
                raw_desc = ""
        items.append(
            {
                "title": title,
                "url": link,
                "description": clean_text(raw_desc),
                "published_at": parse_date(entry),
                "source": source,
                "extra_signals": {},
            }
        )
    return items


def _fetch_hn_source(source: SourceConfig, session: requests.Session) -> list[dict[str, Any]]:
    _respect_rate_limit(source.url)
    resp = session.get(source.url, timeout=REQUEST_TIMEOUT)
    resp.raise_for_status()
    data = resp.json()
    hits = data.get("hits") or []
    items: list[dict[str, Any]] = []
    for hit in hits[:MAX_ITEMS_PER_SOURCE]:
        title = clean_text(hit.get("title"))
        url = str(hit.get("url") or "").strip()
        if not title or not url.startswith(("http://", "https://")):
            continue
        points = int(hit.get("points") or 0)
        comments = int(hit.get("num_comments") or 0)
        created = parse_date({"published": hit.get("created_at")})
        desc = f"Featured on the Hacker News front page with {points} points and {comments} community comments."
        items.append(
            {
                "title": title,
                "url": url,
                "description": desc,
                "published_at": created,
                "source": source,
                "extra_signals": {"points": points, "comments": comments},
            }
        )
    return items


def _fetch_github_trending(source: SourceConfig, session: requests.Session) -> list[dict[str, Any]]:
    if not _is_allowed_by_robots(source.url, session):
        raise PermissionError("Skipped due to robots.txt restriction.")
    _respect_rate_limit(source.url)
    resp = session.get(source.url, timeout=REQUEST_TIMEOUT)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")
    articles = soup.select("article.Box-row")
    items: list[dict[str, Any]] = []
    for art in articles[:8]:
        link_el = art.select_one("h2 a")
        if not link_el or not link_el.get("href"):
            continue
        repo_path = str(link_el["href"]).strip()
        repo_name = re.sub(r"\s+", "", link_el.get_text(" ")).strip("/")
        desc_el = art.select_one("p")
        desc = clean_text(desc_el.get_text(" ") if desc_el else "")
        lang_el = art.select_one("[itemprop='programmingLanguage']")
        lang = clean_text(lang_el.get_text(" ") if lang_el else "")
        stars_el = art.select_one("span.d-inline-block.float-sm-right")
        stars_text = clean_text(stars_el.get_text(" ") if stars_el else "")
        stars_match = re.search(r"([\d,]+)", stars_text)
        stars_today = int(stars_match.group(1).replace(",", "")) if stars_match else 0
        summary_parts = []
        if desc:
            summary_parts.append(desc)
        if lang:
            summary_parts.append(f"Primary language: {lang}.")
        if stars_today:
            summary_parts.append(f"Reported {stars_today} stars gained today on GitHub Trending.")
        items.append(
            {
                "title": f"{repo_name}: {desc[:75]}" if desc else repo_name,
                "url": f"https://github.com{repo_path}",
                "description": " ".join(summary_parts),
                "published_at": datetime.now(timezone.utc),
                "source": source,
                "extra_signals": {"stars": stars_today, "language": lang},
            }
        )
    return items


def _enrich_description_with_trafilatura(url: str, session: requests.Session) -> str:
    """Optionally fetches a short excerpt using trafilatura when a feed lacks a description."""
    try:
        if not _is_allowed_by_robots(url, session):
            return ""
        _respect_rate_limit(url)
        resp = session.get(url, timeout=6)
        if resp.status_code != 200 or "text/html" not in resp.headers.get("Content-Type", ""):
            return ""
        extracted = trafilatura.extract(resp.text, include_comments=False, include_tables=False)
        if not extracted:
            return ""
        return clean_text(extracted)[:700]
    except Exception:
        return ""


def fetch_source(source: SourceConfig) -> tuple[str, list[dict[str, Any]], str | None]:
    session = _make_session()
    try:
        if source.kind == "hn_api":
            return source.name, _fetch_hn_source(source, session), None
        if source.kind == "github_trending":
            return source.name, _fetch_github_trending(source, session), None
        return source.name, _fetch_rss_source(source, session), None
    except Exception as exc:
        return source.name, [], str(exc)
    finally:
        session.close()


def discover_innovations(target_count: int = 12) -> tuple[list[InnovationItem], list[dict[str, Any]]]:
    """Fetches from all configured sources concurrently, filters, deduplicates, ranks, and selects top 10–15."""
    target_count = max(TARGET_MIN_INNOVATIONS, min(TARGET_MAX_INNOVATIONS, target_count))
    raw_candidates: list[dict[str, Any]] = []
    source_report: list[dict[str, Any]] = []

    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
        futures = {executor.submit(fetch_source, src): src for src in SOURCES}
        for future in as_completed(futures):
            src = futures[future]
            name, items, error = future.result()
            if error:
                source_report.append(
                    {"Source": name, "Status": "Unavailable", "Items": 0, "Details": error[:120]}
                )
            else:
                raw_candidates.extend(items)
                source_report.append(
                    {"Source": name, "Status": "Connected", "Items": len(items), "Details": "Fetched cleanly"}
                )

    source_report.sort(key=lambda r: (r["Status"] != "Connected", r["Source"]))

    # Deduplicate and filter low-quality noise
    seen_urls: set[str] = set()
    seen_titles: list[str] = []
    filtered: list[InnovationItem] = []

    for cand in raw_candidates:
        title = cand["title"]
        url = cand["url"]
        desc = cand["description"]
        combined_low = f"{title} {desc}".lower()

        if len(title) < 15:
            continue
        if any(bad in combined_low for bad in LOW_QUALITY_KEYWORDS):
            continue
        if is_duplicate(title, url, seen_urls, seen_titles):
            continue

        src: SourceConfig = cand["source"]
        industry = categorize_industry(title, desc, src.default_industry)
        item = build_rule_based_analysis(
            title=title,
            description=desc,
            industry=industry,
            source_name=src.name,
            url=url,
            published_at=cand["published_at"],
            extra_signals=cand.get("extra_signals") or {},
        )
        item.rank_score = score_item(item, src.credibility)
        seen_urls.add(canonicalize_url(url))
        seen_titles.append(title_signature(title))
        filtered.append(item)

    # Prioritize diversity across industries while preserving top rank quality
    filtered.sort(key=lambda x: x.rank_score, reverse=True)
    selected: list[InnovationItem] = []
    per_industry_count: dict[str, int] = defaultdict(int)

    # Pass 1: At most 2 per industry so the newsletter spans multiple domains
    for item in filtered:
        if len(selected) >= target_count:
            break
        if per_industry_count[item.industry] < 2:
            selected.append(item)
            per_industry_count[item.industry] += 1

    # Pass 2: Fill remaining slots up to target_count
    if len(selected) < target_count:
        selected_urls = {i.url for i in selected}
        for item in filtered:
            if len(selected) >= target_count:
                break
            if item.url not in selected_urls:
                selected.append(item)
                selected_urls.add(item.url)

    # Enrich up to 4 selected items missing descriptions via trafilatura
    session = _make_session()
    enriched_count = 0
    try:
        for idx, item in enumerate(selected):
            if enriched_count >= 4:
                break
            if len(item.raw_description) < 60:
                extracted = _enrich_description_with_trafilatura(item.url, session)
                if extracted:
                    enriched_count += 1
                    rebuilt = build_rule_based_analysis(
                        title=item.title,
                        description=extracted,
                        industry=item.industry,
                        source_name=item.source_name,
                        url=item.url,
                        published_at=item.published_at,
                        extra_signals=item.extra_signals,
                    )
                    rebuilt.rank_score = item.rank_score
                    selected[idx] = rebuilt
    finally:
        session.close()

    return selected, source_report


# ---------------------------------------------------------------------------
# Subscriber Validation
# ---------------------------------------------------------------------------

def parse_subscribers(raw_text: str) -> tuple[list[str], list[str], int]:
    """Splits comma/newline/semicolon-separated emails, validates, and deduplicates."""
    tokens = [t.strip() for t in re.split(r"[\s,;]+", raw_text or "") if t.strip()]
    valid: list[str] = []
    invalid: list[str] = []
    seen: set[str] = set()
    duplicates = 0

    for tok in tokens:
        cleaned = tok.strip("<>\"'").lower()
        if EMAIL_REGEX.match(cleaned):
            if cleaned in seen:
                duplicates += 1
            else:
                seen.add(cleaned)
                valid.append(cleaned)
        else:
            invalid.append(tok)

    return valid, invalid, duplicates


# ---------------------------------------------------------------------------
# HTML Newsletter Generation
# ---------------------------------------------------------------------------

def group_by_industry(items: list[InnovationItem]) -> dict[str, list[InnovationItem]]:
    grouped: dict[str, list[InnovationItem]] = defaultdict(list)
    for item in items:
        grouped[item.industry].append(item)
    return dict(grouped)


def generate_newsletter_html(items: list[InnovationItem], edition_date: str, sender_email: str = "") -> str:
    grouped = group_by_industry(items)
    sections_html: list[str] = []

    for industry, industry_items in grouped.items():
        cards: list[str] = []
        for item in industry_items:
            safe_url = html.escape(item.url, quote=True) if item.url.startswith(("http://", "https://")) else "#"
            cards.append(
                f"""
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;border:1px solid #e4e2dc;border-radius:6px;background-color:#ffffff;">
                  <tr>
                    <td style="padding:20px 22px;">
                      <p style="margin:0 0 6px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#57534e;">
                        {html.escape(item.source_name)} &middot; {html.escape(item.published_label)}
                      </p>
                      <h3 style="margin:0 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:19px;line-height:1.3;color:#141413;">
                        <a href="{safe_url}" target="_blank" rel="noopener noreferrer" style="color:#141413;text-decoration:none;">
                          {html.escape(item.title)}
                        </a>
                      </h3>
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#292524;">
                        <tr><td style="padding:4px 0;"><strong style="color:#141413;">What is it:</strong> {html.escape(item.what_is_it)}</td></tr>
                        <tr><td style="padding:4px 0;"><strong style="color:#141413;">Problem addressed:</strong> {html.escape(item.problem_solved)}</td></tr>
                        <tr><td style="padding:4px 0;"><strong style="color:#141413;">How it works:</strong> {html.escape(item.how_it_works)}</td></tr>
                        <tr><td style="padding:4px 0;"><strong style="color:#141413;">What makes it unique:</strong> {html.escape(item.what_makes_unique)}</td></tr>
                        <tr><td style="padding:4px 0;"><strong style="color:#141413;">Real-world applications:</strong> {html.escape(item.real_world_applications)}</td></tr>
                        <tr><td style="padding:4px 0;"><strong style="color:#141413;">Potential impact:</strong> {html.escape(item.potential_impact)}</td></tr>
                      </table>
                      <p style="margin:14px 0 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;">
                        <a href="{safe_url}" target="_blank" rel="noopener noreferrer" style="color:#1b3b6f;font-weight:bold;text-decoration:underline;">
                          Read original source &rarr;
                        </a>
                      </p>
                    </td>
                  </tr>
                </table>
                """
            )

        sections_html.append(
            f"""
            <div style="margin-top:28px;">
              <h2 style="margin:0 0 14px 0;padding-bottom:8px;border-bottom:1px solid #d6d3cb;font-family:Georgia,'Times New Roman',serif;font-size:21px;color:#1b3b6f;">
                {html.escape(industry)}
              </h2>
              {"".join(cards)}
            </div>
            """
        )

    unsubscribe_contact = html.escape(sender_email) if sender_email else "the sender"
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Innovation Radar — {html.escape(edition_date)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f7f6f2;color:#141413;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f7f6f2;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px;background-color:#ffffff;border:1px solid #e4e2dc;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="padding:32px 32px 24px 32px;background-color:#1b3b6f;color:#ffffff;">
              <p style="margin:0 0 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#dbe5f5;">
                {html.escape(edition_date)} &middot; {len(items)} Selected Innovations &middot; {len(grouped)} Industries
              </p>
              <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:32px;line-height:1.15;color:#ffffff;">
                Innovation Radar
              </h1>
              <p style="margin:10px 0 0 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#e6edf8;">
                A curated briefing of recent engineering, scientific, and technology developments drawn directly from public research feeds and technical publications.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 32px 28px 32px;background-color:#f7f6f2;">
              {"".join(sections_html)}
            </td>
          </tr>
          <tr>
            <td style="padding:22px 32px;background-color:#ffffff;border-top:1px solid #e4e2dc;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#57534e;">
              <p style="margin:0 0 8px 0;">
                Compiled automatically by <strong>Innovation Radar</strong> from public RSS feeds, arXiv, Hacker News, and GitHub Trending. Summaries are extracted from source metadata; verify critical figures in the linked primary publications.
              </p>
              <p style="margin:0;">
                <strong>Unsubscribe:</strong> To stop receiving future editions, simply reply to {unsubscribe_contact} with the subject line &ldquo;Unsubscribe&rdquo; and your address will be removed before the next dispatch.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def generate_plain_text(items: list[InnovationItem], edition_date: str, sender_email: str = "") -> str:
    lines = [
        f"INNOVATION RADAR — {edition_date}",
        f"{len(items)} Selected Innovations",
        "=" * 60,
        "",
    ]
    for industry, group in group_by_industry(items).items():
        lines.append(industry.upper())
        lines.append("-" * len(industry))
        for item in group:
            lines.extend(
                [
                    item.title,
                    f"Source: {item.source_name} | Date: {item.published_label}",
                    f"What is it: {item.what_is_it}",
                    f"Problem addressed: {item.problem_solved}",
                    f"How it works: {item.how_it_works}",
                    f"What makes it unique: {item.what_makes_unique}",
                    f"Real-world applications: {item.real_world_applications}",
                    f"Potential impact: {item.potential_impact}",
                    f"Link: {item.url}",
                    "",
                ]
            )
    lines.append(
        f"Unsubscribe: Reply to {sender_email or 'the sender'} with subject 'Unsubscribe'."
    )
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Gmail SMTP Delivery
# ---------------------------------------------------------------------------

def send_newsletter_via_gmail(
    sender_email: str,
    app_password: str,
    recipients: list[str],
    subject: str,
    html_body: str,
    plain_body: str,
    progress_callback: Any = None,
) -> dict[str, Any]:
    """Sends an individually addressed HTML+text email to each subscriber over Gmail SMTP."""
    clean_password = app_password.replace(" ", "").strip()
    succeeded: list[str] = []
    failed: list[dict[str, str]] = []
    fatal_error: str | None = None

    try:
        server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20)
        server.ehlo()
        server.starttls()
        server.ehlo()
        server.login(sender_email.strip(), clean_password)
    except smtplib.SMTPAuthenticationError:
        return {
            "succeeded": [],
            "failed": [{"email": r, "reason": "Authentication failed"} for r in recipients],
            "fatal_error": (
                "Gmail rejected the email or App Password. Verify 2-Step Verification is enabled "
                "and use a 16-character Gmail App Password."
            ),
        }
    except (smtplib.SMTPException, OSError) as exc:
        return {
            "succeeded": [],
            "failed": [{"email": r, "reason": "SMTP connection error"} for r in recipients],
            "fatal_error": f"Could not connect to {SMTP_HOST}:{SMTP_PORT} ({exc}).",
        }

    try:
        total = len(recipients)
        for idx, recipient in enumerate(recipients, start=1):
            msg = MIMEMultipart("alternative")
            msg["Subject"] = subject
            msg["From"] = f"Innovation Radar <{sender_email.strip()}>"
            msg["To"] = recipient
            msg["Reply-To"] = sender_email.strip()
            msg.attach(MIMEText(plain_body, "plain", "utf-8"))
            msg.attach(MIMEText(html_body, "html", "utf-8"))

            try:
                server.sendmail(sender_email.strip(), [recipient], msg.as_string())
                succeeded.append(recipient)
            except (smtplib.SMTPRecipientsRefused, smtplib.SMTPException, OSError) as exc:
                failed.append({"email": recipient, "reason": str(exc)})

            if progress_callback:
                progress_callback(idx, total, recipient)
            time.sleep(0.15)
    finally:
        try:
            server.quit()
        except Exception:
            pass

    return {"succeeded": succeeded, "failed": failed, "fatal_error": fatal_error}


# ---------------------------------------------------------------------------
# Streamlit User Interface
# ---------------------------------------------------------------------------

def _init_session_state() -> None:
    defaults: dict[str, Any] = {
        "subscribers_raw": "",
        "innovations": [],
        "source_report": [],
        "edition_date": datetime.now().strftime("%B %d, %Y"),
        "newsletter_html": "",
        "newsletter_text": "",
        "newsletter_subject": "",
        "sent_digests": set(),
        "last_delivery_report": None,
    }
    for key, val in defaults.items():
        if key not in st.session_state:
            st.session_state[key] = val


def main() -> None:
    st.set_page_config(
        page_title="Innovation Radar",
        page_icon="📡",
        layout="wide",
        initial_sidebar_state="expanded",
    )
    _init_session_state()

    st.markdown(
        """
        <style>
          .block-container { max-width: 1180px; padding-top: 2rem; padding-bottom: 3rem; }
          h1, h2, h3 { letter-spacing: -0.02em; }
          .ir-meta { font-size: 0.84rem; color: #57534e; margin-bottom: 0.35rem; }
          .ir-card {
            background: #ffffff;
            border: 1px solid #e4e2dc;
            border-radius: 6px;
            padding: 1.15rem 1.35rem;
            margin-bottom: 1rem;
          }
        </style>
        """,
        unsafe_allow_html=True,
    )

    # Sidebar: Step 1 (Subscribers) & Step 2 (Gmail Credentials)
    with st.sidebar:
        st.markdown("## 1. Subscribers")
        st.caption("Session memory only — no database. Separate emails by commas or new lines.")
        raw_subs = st.text_area(
            "Subscriber email addresses",
            key="subscribers_raw",
            height=150,
            placeholder="alice@example.com\nbob@example.com, carol@example.com",
        )
        valid_subs, invalid_subs, dup_count = parse_subscribers(raw_subs)

        st.metric("Valid subscribers", len(valid_subs))
        if dup_count:
            st.caption(f"Removed {dup_count} duplicate address(es).")
        if invalid_subs:
            st.warning(f"Invalid email(s) ignored: {', '.join(invalid_subs)}")

        st.divider()

        st.markdown("## 2. Gmail Account")
        st.caption("Uses smtp.gmail.com (port 587, STARTTLS). Credentials stay in session memory only.")
        gmail_address = st.text_input(
            "Gmail address",
            placeholder="you@gmail.com",
            autocomplete="off",
        ).strip()
        gmail_app_password = st.text_input(
            "Gmail App Password",
            type="password",
            placeholder="16-character App Password",
            autocomplete="off",
        )
        sender_valid = bool(EMAIL_REGEX.match(gmail_address)) if gmail_address else False
        if gmail_address and not sender_valid:
            st.error("Enter a valid Gmail address.")

        st.divider()
        target_count = st.slider(
            "Innovations per edition",
            min_value=TARGET_MIN_INNOVATIONS,
            max_value=TARGET_MAX_INNOVATIONS,
            value=12,
        )

    # Header
    st.title(APP_TITLE)
    st.write(APP_TAGLINE)

    col_action, col_info = st.columns([1.2, 2.8])
    with col_action:
        fetch_clicked = st.button("Fetch Innovations", type="primary", use_container_width=True)
    with col_info:
        st.caption(
            f"Monitors {len(SOURCES)} public sources across {len(INDUSTRIES)} industries "
            "using free RSS feeds and public webpages. No API keys required."
        )

    if fetch_clicked:
        with st.spinner("Scanning public feeds, filtering duplicates, and ranking top innovations..."):
            items, report = discover_innovations(target_count=target_count)
            edition_date = datetime.now().strftime("%B %d, %Y")
            st.session_state["innovations"] = items
            st.session_state["source_report"] = report
            st.session_state["edition_date"] = edition_date
            st.session_state["newsletter_subject"] = f"Innovation Radar — {edition_date}"
            st.session_state["newsletter_html"] = (
                generate_newsletter_html(items, edition_date, gmail_address) if items else ""
            )
            st.session_state["newsletter_text"] = (
                generate_plain_text(items, edition_date, gmail_address) if items else ""
            )
            st.session_state["last_delivery_report"] = None

        if not items:
            st.warning(
                "No innovations could be fetched right now. Check your internet connection or try again shortly."
            )
        else:
            connected = sum(1 for r in report if r["Status"] == "Connected")
            st.success(
                f"Selected {len(items)} innovations across "
                f"{len(group_by_industry(items))} industries from {connected}/{len(report)} reachable sources."
            )

    innovations: list[InnovationItem] = st.session_state["innovations"]
    source_report: list[dict[str, Any]] = st.session_state["source_report"]

    # Tabs
    tab_discover, tab_preview, tab_sources = st.tabs(
        ["Discovered Innovations", "Newsletter Preview & Send", "Source Coverage"]
    )

    with tab_discover:
        if not innovations:
            st.info("Click **Fetch Innovations** above to collect and analyze the latest breakthroughs.")
        else:
            grouped = group_by_industry(innovations)
            selected_filter = st.selectbox(
                "Filter by industry",
                options=["All Industries"] + list(grouped.keys()),
            )
            display_groups = (
                grouped if selected_filter == "All Industries" else {selected_filter: grouped[selected_filter]}
            )
            for industry, items in display_groups.items():
                st.subheader(f"{industry} ({len(items)})")
                for item in items:
                    st.markdown(
                        f"""
                        <div class="ir-card">
                          <div class="ir-meta">{html.escape(item.source_name)} &middot; {html.escape(item.published_label)}</div>
                          <h4 style="margin:0 0 0.5rem 0;">{html.escape(item.title)}</h4>
                        </div>
                        """,
                        unsafe_allow_html=True,
                    )
                    with st.expander("View 10-field innovation analysis"):
                        st.markdown(f"**Industry:** {item.industry}")
                        st.markdown(f"**What is it?** {item.what_is_it}")
                        st.markdown(f"**What problem does it solve?** {item.problem_solved}")
                        st.markdown(f"**How does it work?** {item.how_it_works}")
                        st.markdown(f"**What makes it unique?** {item.what_makes_unique}")
                        st.markdown(f"**Real-world applications:** {item.real_world_applications}")
                        st.markdown(f"**Potential impact:** {item.potential_impact}")
                        st.markdown(f"**Publication date:** {item.published_label}")
                        st.markdown(f"**Evidence:** {item.evidence_note}")
                        st.markdown(f"**Original source:** [{item.url}]({item.url})")

    with tab_preview:
        if not innovations:
            st.info("Fetch innovations first to generate and preview your HTML newsletter.")
        else:
            # Refresh HTML with latest sender email for unsubscribe note
            html_doc = generate_newsletter_html(
                innovations, st.session_state["edition_date"], gmail_address
            )
            text_doc = generate_plain_text(
                innovations, st.session_state["edition_date"], gmail_address
            )
            st.session_state["newsletter_html"] = html_doc
            st.session_state["newsletter_text"] = text_doc

            subject = st.text_input(
                "Newsletter subject line",
                value=st.session_state["newsletter_subject"]
                or f"Innovation Radar — {st.session_state['edition_date']}",
            )
            st.session_state["newsletter_subject"] = subject

            m1, m2, m3 = st.columns(3)
            m1.metric("Recipients", len(valid_subs))
            m2.metric("Innovations", len(innovations))
            m3.metric("Industries", len(group_by_industry(innovations)))

            # Duplicate-send guard digest
            digest_payload = "|".join([subject, ",".join(sorted(valid_subs)), html_doc[:2000]])
            send_digest = hashlib.sha256(digest_payload.encode("utf-8")).hexdigest()
            already_sent = send_digest in st.session_state["sent_digests"]

            if already_sent:
                st.warning(
                    "This exact newsletter edition was already sent to this subscriber list during this session. "
                    "Duplicate sending is blocked automatically to prevent accidental double emails."
                )

            c_send, c_dl = st.columns([1.4, 1.0])
            with c_send:
                can_send = (
                    len(valid_subs) > 0
                    and sender_valid
                    and len(gmail_app_password.replace(" ", "").strip()) >= 8
                    and not already_sent
                )
                send_clicked = st.button(
                    f"Send Newsletter to {len(valid_subs)} Subscriber(s)",
                    type="primary",
                    disabled=not can_send,
                    use_container_width=True,
                )
            with c_dl:
                st.download_button(
                    "Download HTML Newsletter",
                    data=html_doc,
                    file_name=f"innovation-radar-{datetime.now().strftime('%Y-%m-%d')}.html",
                    mime="text/html",
                    use_container_width=True,
                )

            if not can_send and not already_sent:
                missing = []
                if not valid_subs:
                    missing.append("at least one valid subscriber email")
                if not sender_valid:
                    missing.append("a valid Gmail address")
                if len(gmail_app_password.replace(" ", "").strip()) < 8:
                    missing.append("your Gmail App Password")
                st.caption("To enable sending, provide " + ", ".join(missing) + " in the sidebar.")

            if send_clicked:
                progress_bar = st.progress(0.0, text="Connecting to Gmail SMTP...")
                status_box = st.empty()

                def _on_progress(idx: int, total: int, email_addr: str) -> None:
                    progress_bar.progress(idx / total, text=f"Sending {idx}/{total}: {email_addr}")
                    status_box.caption(f"Dispatched private email {idx} of {total}.")

                report = send_newsletter_via_gmail(
                    sender_email=gmail_address,
                    app_password=gmail_app_password,
                    recipients=valid_subs,
                    subject=subject,
                    html_body=html_doc,
                    plain_body=text_doc,
                    progress_callback=_on_progress,
                )
                st.session_state["last_delivery_report"] = report
                if report["succeeded"] and not report["fatal_error"]:
                    st.session_state["sent_digests"].add(send_digest)
                progress_bar.empty()
                status_box.empty()

            delivery = st.session_state.get("last_delivery_report")
            if delivery:
                st.subheader("Delivery Report")
                if delivery["fatal_error"]:
                    st.error(delivery["fatal_error"])
                r1, r2 = st.columns(2)
                r1.metric("Delivered", len(delivery["succeeded"]))
                r2.metric("Failed", len(delivery["failed"]))
                if delivery["failed"]:
                    st.dataframe(delivery["failed"], use_container_width=True)

            st.subheader("Live HTML Preview")
            st.components.v1.html(html_doc, height=760, scrolling=True)

    with tab_sources:
        if not source_report:
            st.write("Configured public sources:")
            st.dataframe(
                [
                    {
                        "Source": s.name,
                        "Type": s.kind,
                        "Default Industry": s.default_industry,
                        "URL": s.homepage,
                    }
                    for s in SOURCES
                ],
                use_container_width=True,
                hide_index=True,
            )
        else:
            st.dataframe(source_report, use_container_width=True, hide_index=True)


if __name__ == "__main__":
    main()
