from django.contrib import admin
from . import models

admin.site.register(models.Tag)
admin.site.register(models.Recipe)
admin.site.register(models.Step)
admin.site.register(models.Ingredient)
admin.site.register(models.IngredientAmount)
admin.site.register(models.Profile)
admin.site.register(models.SavedRecipe)
admin.site.register(models.RecipeList)
admin.site.register(models.RecipeListEntry)
admin.site.register(models.CookbookGroup)
admin.site.register(models.Membership)
admin.site.register(models.GroupRecipe)
admin.site.register(models.GroupInvitation)
