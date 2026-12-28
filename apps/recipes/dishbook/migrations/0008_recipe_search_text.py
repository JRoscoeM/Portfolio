from django.db import migrations, models


def populate_search_text(apps, schema_editor):
    """Fill the new column from each recipe's existing text and ingredients."""
    Recipe = apps.get_model("dishbook", "Recipe")
    for recipe in Recipe.objects.all():
        parts = [recipe.title, recipe.description, recipe.original_author]
        for step in recipe.steps.all():
            for ingredient in step.ingredients.all():
                parts.append(ingredient.name)
        recipe.search_text = " ".join(part for part in parts if part)
        recipe.save(update_fields=["search_text"])


class Migration(migrations.Migration):

    dependencies = [
        ('dishbook', '0007_cookbook_groups'),
    ]

    operations = [
        migrations.AddField(
            model_name='recipe',
            name='search_text',
            field=models.TextField(default='', editable=False),
        ),
        migrations.RunPython(populate_search_text, migrations.RunPython.noop),
    ]
