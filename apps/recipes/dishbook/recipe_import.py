"""Read a recipe from any web page that publishes one, to pre-fill the new-recipe form.

Most recipe sites embed schema.org data for search engines, and the recipe-scrapers library reads
it (plus site-specific quirks for many popular sites), so no list of approved sites is needed.

The server fetches addresses typed by users, so fetch_page only connects to public internet
addresses. It checks every redirect, and connects to the exact address it checked, so a hostname
can't answer with a public address for the check and a private one for the connection.
"""

import http.client
import ipaddress
import logging
import re
import socket
import ssl
import time
import zlib
from urllib.parse import quote, urljoin, urlsplit

from recipe_scrapers import scrape_html

from .ingredient_text import parse_ingredient_line
from .models import Ingredient
from .step_matching import assign_ingredients

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 8
TOTAL_SECONDS = 20
MAX_PAGE_BYTES = 3 * 1024 * 1024
MAX_REDIRECTS = 5
MAX_STEPS = 59  # The step formset allows 60, one of which is the spare blank.
USER_AGENT = "Mozilla/5.0 (compatible; CookbookRecipeImporter/1.0)"


class ImportFailed(Exception):
    """The message is written to be shown to the person importing."""


BAD_ADDRESS = "Enter the full address of a public web page, starting with https://."
UNREACHABLE = "That page couldn't be reached. Check the address and try again."


def _is_public(address):
    ip = ipaddress.ip_address(address.split("%")[0])
    if ip.version == 6:
        # Addresses that carry an IPv4 address are only as public as that address.
        inner = ip.ipv4_mapped or ip.sixtofour
        if inner:
            ip = inner
    return ip.is_global and not ip.is_multicast


def _public_address(host, port):
    try:
        found = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError) as error:
        raise ImportFailed(UNREACHABLE) from error
    addresses = [entry[4][0] for entry in found]
    if not addresses or not all(_is_public(address) for address in addresses):
        raise ImportFailed(BAD_ADDRESS)
    return addresses[0]


class _PinnedHTTPConnection(http.client.HTTPConnection):
    """Connects to an address already checked, while still naming the host in the request."""

    def __init__(self, host, address, port):
        super().__init__(host, port, timeout=TIMEOUT_SECONDS)
        self.address = address

    def connect(self):
        self.sock = socket.create_connection((self.address, self.port), self.timeout)


class _PinnedHTTPSConnection(_PinnedHTTPConnection):
    def connect(self):
        super().connect()
        self.sock = ssl.create_default_context().wrap_socket(self.sock, server_hostname=self.host)


def _split(url):
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError as error:
        raise ImportFailed(BAD_ADDRESS) from error
    default_port = {"http": 80, "https": 443}.get(parts.scheme)
    if not default_port or not parts.hostname or parts.username or port not in (None, default_port):
        raise ImportFailed(BAD_ADDRESS)
    return parts, default_port


def _request(url):
    parts, port = _split(url)
    connection_class = _PinnedHTTPSConnection if parts.scheme == "https" else _PinnedHTTPConnection
    connection = connection_class(parts.hostname, _public_address(parts.hostname, port), port)
    # quote() leaves an already-encoded address alone and encodes spaces and accented letters.
    target = quote(parts.path or "/", safe="/%:@!$&'()*+,;=-._~")
    if parts.query:
        target += "?" + quote(parts.query, safe="/%:@!$&'()*+,;=?-._~")
    connection.request("GET", target, headers={
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
        "Accept-Encoding": "gzip",
    })
    return connection, connection.getresponse()


def _read(response):
    """The body, decompressed, giving up if it is too big or too slow."""
    encoding = (response.getheader("Content-Encoding") or "").lower()
    if encoding not in ("", "identity", "gzip"):
        raise ImportFailed("That page came back in a format that can't be read.")
    decompressor = zlib.decompressobj(16 + zlib.MAX_WBITS) if encoding == "gzip" else None
    deadline = time.monotonic() + TOTAL_SECONDS
    body = bytearray()
    while chunk := response.read1(65536):
        if decompressor:
            chunk = decompressor.decompress(chunk, MAX_PAGE_BYTES - len(body) + 1)
        body += chunk
        if len(body) > MAX_PAGE_BYTES or time.monotonic() > deadline:
            raise ImportFailed("That page is too large or too slow to import.")
    return bytes(body)


def fetch_page(url):
    """Return (html, final_url) for a public web page."""
    try:
        for _ in range(MAX_REDIRECTS + 1):
            connection, response = _request(url)
            try:
                if response.status in (301, 302, 303, 307, 308):
                    url = urljoin(url, response.getheader("Location") or "")
                    continue
                if response.status in (401, 402, 403, 429):
                    raise ImportFailed("That site blocks automatic importing, so you'll need to copy the recipe in by hand.")
                if response.status != 200:
                    raise ImportFailed(f"That page couldn't be loaded (error {response.status}).")
                if "html" not in (response.getheader("Content-Type") or "").lower():
                    raise ImportFailed("That address isn't a web page.")
                charset = response.headers.get_content_charset() or "utf-8"
                body = _read(response)
                try:
                    return body.decode(charset, errors="replace"), url
                except LookupError:
                    return body.decode("utf-8", errors="replace"), url
            finally:
                connection.close()
    except (OSError, http.client.HTTPException, zlib.error, ValueError) as error:
        raise ImportFailed(UNREACHABLE) from error
    raise ImportFailed("That address redirects too many times.")


def _field(scraper, name, default):
    # The library raises a variety of errors for anything a page leaves out.
    try:
        return getattr(scraper, name)() or default
    except Exception:
        return default


def _one_line(text):
    return " ".join(str(text).split())


def _ingredient(line):
    """Tidy a scraped line so parse_ingredient_line reads its amount, which scaling depends on."""
    line = re.sub(r"^[▢□☐•*\-–\s]+", "", _one_line(line))  # Checkboxes and bullets.
    line = line.replace("(, ", "(")
    number = r"(?:\d+/\d+|\d+(?:\.\d+)?|[½⅓⅔¼¾⅛])"
    line = re.sub(r"^(\d+) (?:and|&) (?=\d+/\d+|[½⅓⅔¼¾⅛])", r"\1 ", line)  # "2 and 1/4"
    line = re.sub(rf"^((?:\d+ ?)?{number}) ?(g|kg|ml|l)\b", r"\1 \2", line)  # "500g"
    return re.sub(rf"^((?:\d+ ?)?{number} (?:tsp|tbsp|oz|lb|lbs|g|ml))\.", r"\1", line, flags=re.IGNORECASE)


def _fit(line):
    """Shorten a line until its ingredient name fits the database, cutting at a natural break."""
    limit = Ingredient._meta.get_field("name").max_length
    while len(parse_ingredient_line(line)[2]) > limit or line.count("(") > line.count(")"):
        cut = max(line.rfind(", "), line.rfind(" ("))
        if cut <= 0:
            cut = line.rfind(" ")
        line = line[:cut] if cut > 0 else line[:limit]
    return line


def _step_form(description, lines):
    short = [_fit(line) if len(parse_ingredient_line(line)[2]) > 100 else line for line in lines]
    # Keep the page's full wording with the step wherever a line had to be cut.
    notes = [f"Ingredient note: {line}" for line, cut in zip(lines, short) if line != cut]
    return {"description": "\n\n".join([description, *notes]).strip(), "ingredients": "\n".join(short)}


def _minutes(value):
    return value if isinstance(value, int) and value > 0 else 0


def _steps(instructions):
    """Instruction lines as steps, with section headings ("For the sauce") joined to the next one."""
    steps, heading = [], ""
    for line in map(_one_line, instructions):
        if not line or line.startswith(("Copyright", "©")):
            continue
        if len(line) <= 40 and not line.endswith((".", "!", "?")):
            heading += line.rstrip(":") + ": "
            continue
        steps.append(heading + line)
        heading = ""
    if heading:
        steps.append(heading.rstrip(": "))
    if len(steps) > MAX_STEPS:
        steps[MAX_STEPS - 1:] = [" ".join(steps[MAX_STEPS - 1:])]
    return steps


def _groups(scraper, ingredients):
    """The page's ingredient lines under their headings ("For the sauce"), where it has them."""
    try:
        groups = [
            (group.purpose, [line for line in map(_ingredient, group.ingredients) if line])
            for group in scraper.ingredient_groups()
        ]
    except Exception:  # Site-specific grouping breaks when a site changes its layout.
        groups = []
    if sorted(line for _, lines in groups for line in lines) != sorted(ingredients):
        return [(None, ingredients)]
    return groups


def parse_recipe(html, url):
    """Return {"recipe": form fields, "steps": [...], "guessed": [...]} from a page, or raise ImportFailed."""
    try:
        scraper = scrape_html(html, org_url=url, supported_only=False)
    except Exception as error:
        logger.info("No recipe found at %s", url, exc_info=True)
        raise ImportFailed("No recipe was found on that page.") from error

    ingredients = [line for line in map(_ingredient, _field(scraper, "ingredients", [])) if line]
    steps = _steps(_field(scraper, "instructions_list", []))
    if not ingredients and not steps:
        raise ImportFailed("No recipe was found on that page.")

    prep = _minutes(_field(scraper, "prep_time", 0))
    cook = _minutes(_field(scraper, "cook_time", 0)) or max(_minutes(_field(scraper, "total_time", 0)) - prep, 0)
    serves = re.search(r"\d+", str(_field(scraper, "yields", "")))
    site = urlsplit(url).hostname.removeprefix("www.")
    author = _one_line(_field(scraper, "author", ""))
    credit = f"{author} ({site})" if author and author.lower() != site else site
    description = str(_field(scraper, "description", "")).strip()

    steps = steps or [""]
    assigned, guessed = assign_ingredients(_groups(scraper, ingredients), steps)
    step_forms = [_step_form(text, lines) for text, lines in zip(steps, assigned)]

    return {
        "recipe": {
            "title": _one_line(_field(scraper, "title", ""))[:200],
            "description": f"{description}\n\nSource: {url}".strip(),
            "original_author": credit[:200],
            "prep_time_minutes": prep,
            "cook_time_minutes": cook,
            "serves": int(serves[0]) if serves and int(serves[0]) > 0 else 1,
            # Someone else's writing: private until the importer chooses otherwise.
            "is_public": False,
        },
        "steps": step_forms,
        "guessed": guessed,
    }


def import_recipe(url):
    url = url.strip()
    if "://" not in url:
        url = "https://" + url
    return parse_recipe(*fetch_page(url))
