from django import template

register = template.Library()


@register.filter
def duration(minutes):
    """Show a number of minutes as hours and minutes: 485 -> "8 hr 5 min", 120 -> "2 hr", 45 -> "45 min"."""
    try:
        minutes = int(minutes)
    except (TypeError, ValueError):
        return ""
    hours, minutes = divmod(max(minutes, 0), 60)
    if hours and minutes:
        return f"{hours} hr {minutes} min"
    if hours:
        return f"{hours} hr"
    return f"{minutes} min"
