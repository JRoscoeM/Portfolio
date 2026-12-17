from django.shortcuts import redirect
from django.utils.http import url_has_allowed_host_and_scheme


def safe_next_path(value, fallback):
    """Return value if it is a same-site path, else fallback, so links cannot bounce people off-site."""
    if isinstance(value, str) and value.startswith("/") and url_has_allowed_host_and_scheme(value, allowed_hosts=None):
        return value
    return fallback


def redirect_back(request, fallback):
    """After a POST, return to the page it came from (its "next" field), or to fallback."""
    return redirect(safe_next_path(request.POST.get("next"), fallback))
