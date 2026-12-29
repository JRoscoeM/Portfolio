import json
from unittest import mock

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from dishbook import recipe_import
from dishbook.ingredient_text import parse_ingredient_line
from dishbook.models import Recipe
from dishbook.recipe_import import ImportFailed, fetch_page, parse_recipe
from dishbook.step_matching import assign_ingredients

PAGE_DATA = {
    "@context": "https://schema.org",
    "@type": "Recipe",
    "name": "Toast",
    "description": "Crunchy.",
    "author": {"@type": "Person", "name": "Ann"},
    "recipeYield": "4 servings",
    "prepTime": "PT10M",
    "totalTime": "PT1H",
    "recipeIngredient": ["1 ½ cups flour", "2 eggs"],
    "recipeInstructions": [
        {"@type": "HowToStep", "text": "Mix."},
        {"@type": "HowToSection", "name": "Bake", "itemListElement": [{"@type": "HowToStep", "text": "Bake it."}]},
    ],
}
PAGE = f'<html><head><script type="application/ld+json">{json.dumps(PAGE_DATA)}</script></head></html>'


class ParseRecipeTests(SimpleTestCase):
    def test_reads_a_page_from_a_site_the_library_has_never_heard_of(self):
        parsed = parse_recipe(PAGE, "https://www.some-blog.example/toast")
        self.assertEqual(parsed["recipe"]["title"], "Toast")
        self.assertEqual(parsed["recipe"]["original_author"], "Ann (some-blog.example)")
        self.assertEqual((parsed["recipe"]["prep_time_minutes"], parsed["recipe"]["cook_time_minutes"]), (10, 50))
        self.assertEqual(parsed["recipe"]["serves"], 4)
        self.assertFalse(parsed["recipe"]["is_public"])
        self.assertIn("Source: https://www.some-blog.example/toast", parsed["recipe"]["description"])
        self.assertEqual([step["description"] for step in parsed["steps"]], ["Mix.", "Bake: Bake it."])
        self.assertEqual(parsed["steps"][0]["ingredients"], "1 ½ cups flour\n2 eggs")
        self.assertEqual(parsed["guessed"], ["1 ½ cups flour", "2 eggs"])

    def test_ingredient_lines_are_tidied_so_their_amounts_can_be_scaled(self):
        cases = {
            "2 and 1/4 cups (281g) flour": ("2 1/4", "cups", "(281g) flour"),
            "▢ 1½ cups chickpeas": ("1 1/2", "cups", "chickpeas"),
            "500g beef mince": ("500", "g", "beef mince"),
            "¾ tsp. baking soda": ("3/4", "tsp", "baking soda"),
            "2 eggs (, whisked)": ("2", "", "eggs (whisked)"),
        }
        for line, parts in cases.items():
            with self.subTest(line=line):
                self.assertEqual(parse_ingredient_line(recipe_import._ingredient(line)), parts)

    def test_a_long_ingredient_line_is_shortened_and_kept_in_full_on_its_step(self):
        line = ("6 ounces crisp lettuce leaves, such as baby green leaf or romaine, "
                "chopped or torn into bite-size pieces (about 6 cups)")
        step = recipe_import._step_form("Toss the lettuce.", [line])
        amount, unit, name = parse_ingredient_line(step["ingredients"])
        self.assertEqual((amount, unit), ("6", "ounces"))
        self.assertTrue(name.startswith("crisp lettuce leaves"))
        self.assertLessEqual(len(name), 100)
        self.assertEqual(step["description"], f"Toss the lettuce.\n\nIngredient note: {line}")

    def test_a_page_without_a_recipe_is_refused(self):
        with self.assertRaises(ImportFailed):
            parse_recipe("<html><body>Hello</body></html>", "https://example.com/")


class StepMatchingTests(SimpleTestCase):
    def test_each_ingredient_goes_to_the_step_that_names_it(self):
        steps = ["Whisk the flour and salt.", "Heat the olive oil.", "Stir in the eggs, then drizzle with sesame oil."]
        lines = ["1 cup all-purpose flour", "2 large eggs", "1 tsp sesame oil", "1 tbsp olive oil", "1/2 tsp salt"]
        assigned, guessed = assign_ingredients([(None, lines)], steps)
        self.assertEqual(assigned, [[lines[0], lines[4]], [lines[3]], [lines[1], lines[2]]])
        self.assertEqual(guessed, [])

    def test_a_named_group_goes_where_the_group_is_used(self):
        steps = ["Brown the beef.", "Add the beans and all of the ingredients for the chili seasoning.", "Adjust the salt."]
        groups = [(None, ["1 lb ground beef", "1 can beans"]), ("Chili Seasoning", ["1 tsp cumin", "1 tsp salt"])]
        assigned, _ = assign_ingredients(groups, steps)
        self.assertEqual(assigned, [["1 lb ground beef"], ["1 can beans", "1 tsp cumin", "1 tsp salt"], []])

    def test_an_ingredient_listed_twice_goes_to_two_steps(self):
        assigned, _ = assign_ingredients([(None, ["1 tsp vanilla", "2 tsp vanilla"])], ["Add vanilla.", "Beat in vanilla."])
        self.assertEqual(assigned, [["1 tsp vanilla"], ["2 tsp vanilla"]])


class FetchSafetyTests(SimpleTestCase):
    def test_only_public_web_addresses_are_fetched(self):
        for url in [
            "file:///etc/passwd", "ftp://example.com/", "http://localhost/", "http://127.0.0.1/",
            "http://10.0.0.5/", "http://192.168.1.1/", "http://169.254.169.254/latest/meta-data/",
            "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://2130706433/", "http://0.0.0.0/",
            "https://example.com:8080/", "https://user@example.com/",
        ]:
            with self.subTest(url=url), mock.patch.object(recipe_import.socket, "create_connection") as connect:
                with self.assertRaises(ImportFailed):
                    fetch_page(url)
                connect.assert_not_called()

    def test_a_redirect_to_a_private_address_is_refused(self):
        response = mock.Mock(status=302)
        response.getheader.return_value = "http://127.0.0.1/admin"
        with mock.patch.object(recipe_import, "_public_address", wraps=recipe_import._public_address) as check:
            with mock.patch.object(recipe_import._PinnedHTTPConnection, "request"), mock.patch.object(
                recipe_import._PinnedHTTPConnection, "getresponse", return_value=response
            ):
                with self.assertRaises(ImportFailed):
                    fetch_page("http://93.184.215.14/")
        self.assertEqual(check.call_count, 2)


class ImportViewTests(TestCase):
    def setUp(self):
        self.client.force_login(User.objects.create_user(username="cook"))
        self.url = reverse("import_recipe")

    def test_sign_in_is_required(self):
        self.client.logout()
        self.assertEqual(self.client.get(self.url).status_code, 302)

    def test_import_fills_the_form_and_saving_it_creates_a_private_recipe(self):
        with mock.patch.object(recipe_import, "fetch_page", return_value=(PAGE, "https://some-blog.example/toast")):
            response = self.client.post(self.url, {"url": "some-blog.example/toast"})
        self.assertContains(response, f'action="{reverse("new_recipe")}"')
        self.assertFalse(Recipe.objects.exists())

        # Submit the form exactly as it was filled in.
        editor = response.context["editor"]
        data = {}
        forms = [editor.recipe_form, editor.step_formset.management_form, *editor.step_formset.forms]
        for form in forms:
            for field in form:
                value = field.value()
                if value is not None and value is not False and value != []:
                    data[field.html_name] = value
        self.client.post(reverse("new_recipe"), data)

        recipe = Recipe.objects.get()
        self.assertEqual((recipe.title, recipe.is_public, recipe.steps.count()), ("Toast", False, 2))
        self.assertEqual([str(i) for i in recipe.steps.first().ingredients.all()], ["1 1/2 cups flour", "2 eggs"])

    def test_failures_are_explained(self):
        response = self.client.post(self.url, {"url": "http://127.0.0.1/"})
        self.assertContains(response, "public web page")

    def test_imports_are_rate_limited(self):
        with mock.patch("dishbook.editing_views.import_recipe", side_effect=ImportFailed("nope")) as importer:
            for _ in range(12):
                response = self.client.post(self.url, {"url": "https://example.com/"})
        self.assertEqual(importer.call_count, 10)
        self.assertContains(response, "a lot of imports")
