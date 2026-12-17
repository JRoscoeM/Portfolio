from django.urls import path

from . import editing_views, library_views, views

urlpatterns = [
    path("", views.index, name="index"),
    path("recipe/new/", editing_views.new_recipe, name="new_recipe"),
    path("recipe/<int:recipe_id>/", views.recipe, name="recipe"),
    path("recipe/<int:recipe_id>/cook/", views.cooking, name="cooking"),
    path("recipe/<int:recipe_id>/edit/", editing_views.edit_recipe, name="edit_recipe"),
    path("recipe/<int:recipe_id>/delete/", editing_views.delete_recipe, name="delete_recipe"),
    path("recipe/<int:recipe_id>/save/", library_views.save_recipe, name="save_recipe"),
    path("recipe/<int:recipe_id>/unsave/", library_views.unsave_recipe, name="unsave_recipe"),
    path("recipe/<int:recipe_id>/lists/", library_views.update_recipe_lists, name="update_recipe_lists"),
    path("mine/", library_views.my_recipes, name="my_recipes"),
    path("mine/saved/", library_views.saved_recipes, name="saved_recipes"),
    path("mine/lists/", library_views.my_lists, name="my_lists"),
    path("lists/new/", library_views.create_list, name="create_list"),
    path("lists/<int:list_id>/", library_views.recipe_list, name="recipe_list"),
    path("lists/<int:list_id>/edit/", library_views.edit_list, name="edit_list"),
    path("lists/<int:list_id>/delete/", library_views.delete_list, name="delete_list"),
    path("lists/<int:list_id>/remove/<int:recipe_id>/", library_views.remove_from_list, name="remove_from_list"),
    path("profile/<str:username>/", views.profile, name="profile"),
    path("s", views.search, name="search"),
    path("login", views.signin, name="signin"),
    path("login/google/", views.google_login, name="google_login"),
    path("login/google/callback/", views.google_callback, name="google_callback"),
    path("logout", views.signout, name="signout"),
]
