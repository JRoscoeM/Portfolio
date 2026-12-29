from django.conf import settings
from django.contrib import messages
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


def public_url(request, path):
    """The full address of path on the site's public domain, for links that leave the site.

    Visitors reach the cookbook through the portfolio's domain, which is not the address requests
    arrive at, so links sent elsewhere (sign-in callbacks, invitations) use COOKBOOK_PUBLIC_ORIGIN.
    """
    origin = settings.COOKBOOK_PUBLIC_ORIGIN
    return f"{origin}{path}" if origin else request.build_absolute_uri(path)


def flash_form_errors(request, form):
    """For a small form posted from another page: show its errors there, as messages."""
    for errors in form.errors.values():
        for error in errors:
            messages.error(request, error)
