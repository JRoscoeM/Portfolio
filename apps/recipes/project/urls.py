from django.contrib import admin
from django.http import HttpResponsePermanentRedirect, JsonResponse
from django.urls import include, path, re_path

from dishbook.health import check as health_check
from dishbook.views import admin_login

# Group Cookbook is served under /recipes/ so the portfolio site (www.roscoemoedl.com) can proxy
# /recipes/* to this deployment. The same paths work on dishbook-recipes.vercel.app directly.
URL_PREFIX = "recipes/"


def health(request):
    healthy, details = health_check()
    status = "ok" if healthy else "error"
    return JsonResponse({"status": status, "service": "dishbook", **details}, status=200 if healthy else 503)


def moved_to_prefix(request, rest=""):
    # Pages used to live at the site root; send old links and bookmarks to their new address.
    target = f"/{URL_PREFIX}{rest}"
    query = request.META.get("QUERY_STRING", "")
    return HttpResponsePermanentRedirect(f"{target}?{query}" if query else target)


urlpatterns = [
    path("healthz/", health, name="health"),
    # The admin has no password form of its own; it sends people through Google sign-in.
    path(f"{URL_PREFIX}admin/login/", admin_login, name="admin_login"),
    path(f"{URL_PREFIX}admin/", admin.site.urls),
    path(URL_PREFIX, include("dishbook.urls")),
    re_path(r"^(?P<rest>(?:admin/.*|recipe/.*|profile/.*|s|login|logout)?)$", moved_to_prefix),
]
