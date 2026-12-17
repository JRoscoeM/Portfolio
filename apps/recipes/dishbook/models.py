from django.contrib.auth.models import User
from django.db import models
from django.db.models import Case, Count, Exists, IntegerField, OuterRef, Q, Value, When


class Tag(models.Model):
    name = models.CharField(max_length=40)

    def __str__(self):
        return self.name


class RecipeQuerySet(models.QuerySet):
    def public(self):
        return self.filter(is_public=True)

    def visible_to(self, user):
        """Recipes this user may open: every public recipe, plus their own private ones."""
        return self.filter(_visible_recipe_filter(user))

    def search(self, query):
        """Recipes matching every word of query, best matches first.

        A word matches a recipe's title, description, "original recipe by" credit, author's name or
        username, one of its tags, or one of its ingredients, ignoring case. "tag:dinner" instead
        lists the recipes tagged exactly "dinner". Recipes whose title contains the whole query come
        first, then the rest, newest first within each group.
        """
        query = " ".join(query.split())
        if query.lower().startswith("tag:"):
            tag_name = query[len("tag:"):].strip()
            return self.filter(tags__name__iexact=tag_name).distinct().order_by("-id")

        matches = self
        for word in query.split():
            # Exists() rather than a join, so a recipe with several matching ingredients is listed once.
            matches = matches.filter(
                Q(title__icontains=word)
                | Q(description__icontains=word)
                | Q(original_author__icontains=word)
                | Q(author__username__icontains=word)
                | Q(author__first_name__icontains=word)
                | Q(author__last_name__icontains=word)
                | Exists(Tag.objects.filter(recipe=OuterRef("pk"), name__icontains=word))
                | Exists(Ingredient.objects.filter(step__recipe=OuterRef("pk"), name__icontains=word))
            )
        return matches.annotate(
            title_match=Case(
                When(title__icontains=query, then=Value(0)), default=Value(1), output_field=IntegerField()
            )
        ).order_by("title_match", "-id")


def _visible_recipe_filter(user, prefix=""):
    # The Recipe.visible_to rule, as a Q usable from a related model through prefix.
    rule = Q(**{f"{prefix}is_public": True})
    if user.is_authenticated:
        rule |= Q(**{f"{prefix}author": user})
    return rule


class Recipe(models.Model):
    title = models.CharField(max_length=200)
    description = models.TextField()
    # Credit for the cook a recipe was adapted from, shown as "Original recipe by …". Blank when
    # the recipe is the author's own.
    original_author = models.CharField("original recipe by", max_length=200, blank=True)
    prep_time_minutes = models.IntegerField(default=0)
    cook_time_minutes = models.IntegerField(default=0)
    serves = models.IntegerField(default=1)
    author = models.ForeignKey(User, on_delete=models.CASCADE)
    photo = models.ImageField(upload_to="media/", null=True, blank=True)
    is_public = models.BooleanField(default=True)
    tags = models.ManyToManyField(Tag, blank=True)

    objects = RecipeQuerySet.as_manager()

    def is_visible_to(self, user):
        return self.is_public or (user.is_authenticated and self.author_id == user.id)

    def total_time(self):
        return self.prep_time_minutes + self.cook_time_minutes

    def __str__(self):
        return self.title


class Step(models.Model):
    recipe = models.ForeignKey(Recipe, on_delete=models.CASCADE, related_name="steps")
    order = models.IntegerField()
    description = models.TextField()

    class Meta:
        ordering = ["order"]

    def __str__(self):
        return f"{self.recipe.title} step {self.order}"


class Ingredient(models.Model):
    step = models.ForeignKey(Step, on_delete=models.CASCADE, related_name="ingredients")
    amount = models.CharField(max_length=40)
    unit = models.CharField(max_length=40, blank=True)
    name = models.CharField(max_length=100)

    def __str__(self):
        pieces = [self.amount, self.unit, self.name]
        return " ".join(piece for piece in pieces if piece).strip()


class IngredientAmount(models.Model):
    ingredient = models.OneToOneField(
        Ingredient,
        on_delete=models.CASCADE,
        related_name="structured_amount",
    )
    quantity = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    unit = models.CharField(max_length=40, blank=True)
    is_scalable = models.BooleanField(default=True)
    package_quantity = models.DecimalField(
        max_digits=8,
        decimal_places=2,
        null=True,
        blank=True,
    )
    package_unit = models.CharField(max_length=40, blank=True)

    def __str__(self):
        pieces = [self.quantity, self.unit, self.ingredient.name]
        return " ".join(str(piece) for piece in pieces if piece not in (None, "")).strip()


class GoogleAccount(models.Model):
    """Links a Django user to the Google account they sign in with."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="google_account")
    # Google's stable account id (the OpenID `sub` claim); unlike an email address it never changes.
    subject = models.CharField(max_length=255, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user.username} (Google)"


class Profile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    bio = models.TextField(blank=True)
    photo = models.ImageField(upload_to="media/", null=True, blank=True)

    def __str__(self):
        return self.user.username


class SavedRecipe(models.Model):
    """A bookmark of someone else's recipe. A user's own recipes are listed as theirs, not saved."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="saved_recipes")
    recipe = models.ForeignKey(Recipe, on_delete=models.CASCADE, related_name="saves")
    saved_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-saved_at"]
        constraints = [
            models.UniqueConstraint(fields=["user", "recipe"], name="unique_saved_recipe"),
        ]

    def __str__(self):
        return f"{self.user.username} saved {self.recipe.title}"


class RecipeListQuerySet(models.QuerySet):
    def visible_to(self, user):
        if user.is_authenticated:
            return self.filter(Q(is_public=True) | Q(owner=user))
        return self.filter(is_public=True)

    def with_recipe_counts(self, viewer):
        """Annotate recipe_count: how many of each list's recipes the viewer can open."""
        return self.annotate(
            recipe_count=Count("recipes", filter=_visible_recipe_filter(viewer, "recipes__"), distinct=True)
        )


class RecipeList(models.Model):
    """A named collection a user keeps, such as "Thanksgiving". Independent of saved recipes."""

    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name="recipe_lists")
    name = models.CharField(max_length=80)
    is_public = models.BooleanField(
        default=False, help_text="Public lists appear on the owner's profile."
    )
    created_at = models.DateTimeField(auto_now_add=True)
    recipes = models.ManyToManyField(Recipe, through="RecipeListEntry", related_name="lists", blank=True)

    objects = RecipeListQuerySet.as_manager()

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["owner", "name"], name="unique_list_name_per_owner"),
        ]

    def __str__(self):
        return f"{self.name} ({self.owner.username})"


class RecipeListEntry(models.Model):
    recipe_list = models.ForeignKey(RecipeList, on_delete=models.CASCADE, related_name="entries")
    recipe = models.ForeignKey(Recipe, on_delete=models.CASCADE, related_name="list_entries")
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-added_at"]
        constraints = [
            models.UniqueConstraint(fields=["recipe_list", "recipe"], name="unique_recipe_per_list"),
        ]

    def __str__(self):
        return f"{self.recipe.title} in {self.recipe_list.name}"
