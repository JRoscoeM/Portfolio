from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse

from dishbook.models import Ingredient, Recipe, Step, Tag


class SearchTests(TestCase):
    def setUp(self):
        self.cook = User.objects.create_user(username="cook", first_name="Casey", last_name="Baker")
        self.stew = self.recipe("Beef Stew", "Rich and slow.", original_author="J. Kenji López-Alt (Serious Eats)",
                                ingredients=["chuck roast", "carrots", "beef stock"], tags=["dinner"])
        self.cookies = self.recipe("Chewy Cookies", "Brown sugar makes them chewy.", ingredients=["bread flour", "brown sugar"])
        self.salad = self.recipe("Carrot Salad", "Bright and crunchy.", ingredients=["carrots", "lemon"])
        self.hidden = self.recipe("Secret Carrot Cake", "Hidden.", ingredients=["carrots"], is_public=False)

    def recipe(self, title, description, ingredients=(), tags=(), **fields):
        recipe = Recipe.objects.create(title=title, description=description, author=self.cook, **fields)
        step = Step.objects.create(recipe=recipe, order=1, description="Cook.")
        for name in ingredients:
            Ingredient.objects.create(step=step, amount="1", unit="", name=name)
        for name in tags:
            recipe.tags.add(Tag.objects.get_or_create(name=name)[0])
        return recipe

    def search(self, query, **params):
        response = self.client.get(reverse("search"), {"q": query, **params})
        self.assertEqual(response.status_code, 200)
        return [recipe.title for recipe in response.context["recipes"]]

    def test_matches_ingredients_descriptions_credits_authors_and_tags(self):
        self.assertEqual(self.search("chuck"), ["Beef Stew"])
        self.assertEqual(self.search("CRUNCHY"), ["Carrot Salad"])
        self.assertEqual(self.search("kenji"), ["Beef Stew"])
        self.assertEqual(self.search("baker"), ["Carrot Salad", "Chewy Cookies", "Beef Stew"])
        self.assertEqual(self.search("dinner"), ["Beef Stew"])

    def test_every_word_must_match(self):
        self.assertEqual(self.search("carrots lemon"), ["Carrot Salad"])
        self.assertEqual(self.search("carrots flour"), [])

    def test_title_matches_come_first(self):
        # The stew only mentions carrots in its ingredients, so the salad, titled "Carrot", leads.
        self.assertEqual(self.search("carrot"), ["Carrot Salad", "Beef Stew"])

    def test_a_recipe_matching_several_ingredients_is_listed_once(self):
        # "b" is in the stew's title, so it leads; each recipe matches several ingredients but shows once.
        self.assertEqual(self.search("b"), ["Beef Stew", "Carrot Salad", "Chewy Cookies"])

    def test_private_recipes_appear_only_for_people_who_can_open_them(self):
        self.assertNotIn("Secret Carrot Cake", self.search("carrot"))
        self.client.force_login(User.objects.create_user(username="stranger"))
        self.assertNotIn("Secret Carrot Cake", self.search("carrot"))
        self.client.force_login(self.cook)
        self.assertIn("Secret Carrot Cake", self.search("carrot"))

    def test_empty_query_lists_every_public_recipe_newest_first(self):
        self.assertEqual(self.search(""), ["Carrot Salad", "Chewy Cookies", "Beef Stew"])

    def test_tag_prefix_matches_the_whole_tag_name(self):
        self.assertEqual(self.search("tag:Dinner"), ["Beef Stew"])
        self.assertEqual(self.search("tag:din"), [])

    def test_results_are_paginated_and_page_links_keep_the_query(self):
        for n in range(30):
            self.recipe(f"Soup {n}", "Warm.")

        response = self.client.get(reverse("search"), {"q": "soup"})

        self.assertEqual(len(response.context["recipes"]), 24)
        self.assertContains(response, "30 recipes")
        self.assertContains(response, 'href="?q=soup&amp;page=2"')
        self.assertEqual(len(self.search("soup", page=2)), 6)
