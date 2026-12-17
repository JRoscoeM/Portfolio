"""My recipes (added vs saved), saving, and custom lists."""

import re

from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse

from dishbook.models import Profile, Recipe, RecipeList, SavedRecipe


class LibraryTestCase(TestCase):
    def setUp(self):
        self.cook = User.objects.create_user(username="cook", first_name="Casey")
        self.friend = User.objects.create_user(username="friend", first_name="Frankie")
        for user in (self.cook, self.friend):
            Profile.objects.create(user=user)
        self.own = Recipe.objects.create(title="My Pancakes", description="Mine", author=self.cook)
        self.own_private = Recipe.objects.create(title="My Secret Sauce", description="Mine", author=self.cook, is_public=False)
        self.theirs = Recipe.objects.create(title="Friend's Stew", description="Theirs", author=self.friend)
        self.theirs_private = Recipe.objects.create(title="Friend's Secret", description="Theirs", author=self.friend, is_public=False)
        self.client.force_login(self.cook)

    def titles(self, response):
        return [recipe.title for recipe in response.context["recipes"]]


class MyRecipesTests(LibraryTestCase):
    def test_requires_sign_in(self):
        self.client.logout()
        for name in ("my_recipes", "saved_recipes", "my_lists"):
            response = self.client.get(reverse(name))
            self.assertEqual(response.status_code, 302, name)
            self.assertTrue(response["Location"].startswith(reverse("signin")), name)

    def test_added_shows_only_the_users_own_recipes_including_private_ones(self):
        SavedRecipe.objects.create(user=self.cook, recipe=self.theirs)

        response = self.client.get(reverse("my_recipes"))

        self.assertEqual(self.titles(response), ["My Secret Sauce", "My Pancakes"])
        self.assertContains(response, "Private")
        self.assertEqual((response.context["added_count"], response.context["saved_count"]), (2, 1))

    def test_saved_shows_only_saved_recipes(self):
        SavedRecipe.objects.create(user=self.cook, recipe=self.theirs)

        response = self.client.get(reverse("saved_recipes"))

        self.assertEqual(self.titles(response), ["Friend's Stew"])
        self.assertContains(response, reverse("unsave_recipe", args=[self.theirs.id]))

    def test_home_page_still_shows_everyone_s_public_recipes_to_signed_in_users(self):
        response = self.client.get(reverse("index"))
        self.assertEqual(self.titles(response), ["Friend's Stew", "My Pancakes"])

    def test_header_links_to_my_recipes_and_new_recipe_only_when_signed_in(self):
        page = self.client.get(reverse("index"))
        self.assertContains(page, f'href="{reverse("my_recipes")}"')
        self.assertContains(page, f'href="{reverse("new_recipe")}"')
        self.client.logout()
        page = self.client.get(reverse("index"))
        self.assertNotContains(page, f'href="{reverse("my_recipes")}"')
        self.assertNotContains(page, f'href="{reverse("new_recipe")}"')

    def test_signed_in_pages_stay_under_the_url_prefix(self):
        recipe_list = RecipeList.objects.create(owner=self.cook, name="Brunch")
        recipe_list.recipes.add(self.theirs)
        SavedRecipe.objects.create(user=self.cook, recipe=self.theirs)
        pages = [
            reverse("my_recipes"), reverse("saved_recipes"), reverse("my_lists"),
            reverse("recipe_list", args=[recipe_list.id]), reverse("new_recipe"),
            reverse("edit_recipe", args=[self.own.id]), reverse("recipe", args=[self.theirs.id]),
        ]
        for url in pages:
            html = self.client.get(url).content.decode()
            for attribute in ("href", "src", "action"):
                for value in re.findall(rf'{attribute}="(/[^"]*)"', html):
                    self.assertTrue(value.startswith("/recipes/"), f"{url}: {attribute}={value}")


class SaveRecipeTests(LibraryTestCase):
    def test_save_and_unsave(self):
        url = reverse("recipe", args=[self.theirs.id])
        response = self.client.post(reverse("save_recipe", args=[self.theirs.id]), {"next": url})
        self.assertRedirects(response, url, fetch_redirect_response=False)
        self.client.post(reverse("save_recipe", args=[self.theirs.id]))  # Saving twice is harmless.
        self.assertEqual(SavedRecipe.objects.filter(user=self.cook, recipe=self.theirs).count(), 1)

        page = self.client.get(url)
        self.assertTrue(page.context["is_saved"])
        self.assertContains(page, reverse("unsave_recipe", args=[self.theirs.id]))

        self.client.post(reverse("unsave_recipe", args=[self.theirs.id]))
        self.assertFalse(SavedRecipe.objects.exists())

    def test_own_recipes_are_not_saved(self):
        self.client.post(reverse("save_recipe", args=[self.own.id]))
        self.assertFalse(SavedRecipe.objects.exists())

    def test_cannot_save_someone_else_s_private_recipe(self):
        response = self.client.post(reverse("save_recipe", args=[self.theirs_private.id]))
        self.assertEqual(response.status_code, 404)

    def test_saving_needs_a_post_from_a_signed_in_user(self):
        self.assertEqual(self.client.get(reverse("save_recipe", args=[self.theirs.id])).status_code, 405)
        self.client.logout()
        response = self.client.post(reverse("save_recipe", args=[self.theirs.id]))
        self.assertTrue(response["Location"].startswith(reverse("signin")))
        self.assertFalse(SavedRecipe.objects.exists())
        # Visitors are offered sign-in instead of a Save button.
        self.assertContains(self.client.get(reverse("recipe", args=[self.theirs.id])), "Sign in to save")

    def test_next_cannot_redirect_off_site(self):
        response = self.client.post(reverse("save_recipe", args=[self.theirs.id]), {"next": "//evil.example/"})
        self.assertEqual(response["Location"], reverse("recipe", args=[self.theirs.id]))

    def test_a_saved_recipe_that_goes_private_drops_out_of_view(self):
        SavedRecipe.objects.create(user=self.cook, recipe=self.theirs)
        self.theirs.is_public = False
        self.theirs.save()

        response = self.client.get(reverse("saved_recipes"))

        self.assertEqual(self.titles(response), [])
        self.assertEqual(response.context["saved_count"], 0)


class RecipeListTests(LibraryTestCase):
    def test_create_a_list(self):
        response = self.client.post(reverse("create_list"), {"name": "  Thanksgiving  "})
        recipe_list = RecipeList.objects.get()
        self.assertRedirects(response, reverse("recipe_list", args=[recipe_list.id]), fetch_redirect_response=False)
        self.assertEqual((recipe_list.name, recipe_list.owner, recipe_list.is_public), ("Thanksgiving", self.cook, False))

    def test_list_names_are_unique_per_user_ignoring_case(self):
        RecipeList.objects.create(owner=self.cook, name="Brunch")
        RecipeList.objects.create(owner=self.friend, name="Dinner")

        response = self.client.post(reverse("create_list"), {"name": "brunch"})
        self.assertContains(response, "You already have a list with that name.")
        self.client.post(reverse("create_list"), {"name": "Dinner"})  # Another user's name is fine.
        self.assertEqual(self.cook.recipe_lists.count(), 2)

    def test_add_a_recipe_to_lists_from_its_page(self):
        brunch = RecipeList.objects.create(owner=self.cook, name="Brunch")
        holidays = RecipeList.objects.create(owner=self.cook, name="Holidays")
        holidays.recipes.add(self.theirs)
        friends_list = RecipeList.objects.create(owner=self.friend, name="Theirs")
        friends_list.recipes.add(self.theirs)

        page = self.client.get(reverse("recipe", args=[self.theirs.id]))
        self.assertEqual(list(page.context["list_form"].initial["lists"]), [holidays.id])
        self.assertNotContains(page, "Theirs</label>")

        # Tick Brunch, untick Holidays, and start a new list in one go.
        self.client.post(
            reverse("update_recipe_lists", args=[self.theirs.id]),
            {"lists": [brunch.id], "new_list_name": "Stews"},
        )

        self.assertEqual(
            sorted(self.theirs.lists.values_list("name", flat=True)), ["Brunch", "Stews", "Theirs"]
        )
        self.assertFalse(SavedRecipe.objects.exists())  # Lists are independent of saving.

    def test_cannot_put_recipes_in_someone_else_s_list(self):
        friends_list = RecipeList.objects.create(owner=self.friend, name="Theirs")
        self.client.post(reverse("update_recipe_lists", args=[self.own.id]), {"lists": [friends_list.id]})
        self.assertFalse(friends_list.recipes.exists())

    def test_cannot_list_a_recipe_you_cannot_see(self):
        response = self.client.post(reverse("update_recipe_lists", args=[self.theirs_private.id]), {"new_list_name": "x"})
        self.assertEqual(response.status_code, 404)
        self.assertFalse(RecipeList.objects.exists())

    def test_private_lists_are_only_visible_to_their_owner(self):
        recipe_list = RecipeList.objects.create(owner=self.cook, name="Secret menu")
        url = reverse("recipe_list", args=[recipe_list.id])
        self.assertEqual(self.client.get(url).status_code, 200)

        self.client.force_login(self.friend)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.client.logout()
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertNotContains(self.client.get(reverse("profile", args=["cook"])), "Secret menu")

    def test_public_lists_appear_on_the_profile_and_show_only_recipes_the_viewer_may_see(self):
        recipe_list = RecipeList.objects.create(owner=self.cook, name="Favorites", is_public=True)
        recipe_list.recipes.add(self.own, self.own_private, self.theirs)

        self.client.logout()
        profile = self.client.get(reverse("profile", args=["cook"]))
        self.assertContains(profile, "Favorites")
        self.assertContains(profile, "2 recipes")

        page = self.client.get(reverse("recipe_list", args=[recipe_list.id]))
        self.assertEqual(sorted(self.titles(page)), ["Friend's Stew", "My Pancakes"])
        self.assertFalse(page.context["is_owner"])
        self.assertNotContains(page, reverse("delete_list", args=[recipe_list.id]))

        self.client.force_login(self.cook)
        page = self.client.get(reverse("recipe_list", args=[recipe_list.id]))
        self.assertEqual(len(page.context["recipes"]), 3)

    def test_owner_can_rename_share_remove_from_and_delete_a_list(self):
        recipe_list = RecipeList.objects.create(owner=self.cook, name="Brunch")
        recipe_list.recipes.add(self.own, self.theirs)

        self.client.post(reverse("edit_list", args=[recipe_list.id]), {"name": "Sunday brunch", "is_public": "on"})
        recipe_list.refresh_from_db()
        self.assertEqual((recipe_list.name, recipe_list.is_public), ("Sunday brunch", True))

        self.client.post(reverse("remove_from_list", args=[recipe_list.id, self.theirs.id]))
        self.assertEqual(list(recipe_list.recipes.all()), [self.own])

        response = self.client.post(reverse("delete_list", args=[recipe_list.id]))
        self.assertRedirects(response, reverse("my_lists"), fetch_redirect_response=False)
        self.assertFalse(RecipeList.objects.exists())
        self.assertTrue(Recipe.objects.filter(id=self.own.id).exists())

    def test_other_users_cannot_change_a_list(self):
        recipe_list = RecipeList.objects.create(owner=self.cook, name="Brunch", is_public=True)
        recipe_list.recipes.add(self.own)
        self.client.force_login(self.friend)

        self.assertEqual(self.client.post(reverse("edit_list", args=[recipe_list.id]), {"name": "Mine now"}).status_code, 404)
        self.assertEqual(self.client.post(reverse("remove_from_list", args=[recipe_list.id, self.own.id])).status_code, 404)
        self.assertEqual(self.client.post(reverse("delete_list", args=[recipe_list.id])).status_code, 404)
        recipe_list.refresh_from_db()
        self.assertEqual((recipe_list.name, recipe_list.recipes.count()), ("Brunch", 1))

    def test_my_lists_counts_recipes(self):
        recipe_list = RecipeList.objects.create(owner=self.cook, name="Brunch")
        recipe_list.recipes.add(self.own, self.own_private, self.theirs, self.theirs_private)

        response = self.client.get(reverse("my_lists"))

        self.assertEqual(response.context["recipe_lists"][0].recipe_count, 3)  # Not the friend's private one.
        self.assertContains(response, "3 recipes")
