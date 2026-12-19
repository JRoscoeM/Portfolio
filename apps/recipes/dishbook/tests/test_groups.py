"""Group cookbooks: membership, invitations, sharing, and who can see what."""

import re
from datetime import timedelta
from urllib.parse import unquote

from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from dishbook.models import CookbookGroup, GroupInvitation, GroupRecipe, Membership, Profile, Recipe, RecipeList
from dishbook.tests.test_recipe_editing import recipe_post


@override_settings(COOKBOOK_PUBLIC_ORIGIN="https://www.roscoemoedl.com")
class GroupTestCase(TestCase):
    def setUp(self):
        self.owner = self.user("owner", "Olive")
        self.member = self.user("member", "Max")
        self.outsider = self.user("outsider", "Otto")
        self.group = CookbookGroup.objects.create(name="Family", owner=self.owner)
        for user in (self.owner, self.member):
            Membership.objects.create(group=self.group, user=user)
        self.member_private = Recipe.objects.create(title="Max's Secret Chili", description="", author=self.member, is_public=False)
        self.outsider_private = Recipe.objects.create(title="Otto's Secret", description="", author=self.outsider, is_public=False)
        self.outsider_public = Recipe.objects.create(title="Otto's Stew", description="", author=self.outsider)

    def user(self, username, first_name):
        user = User.objects.create_user(username=username, first_name=first_name)
        Profile.objects.create(user=user)
        return user

    def share(self, recipe, user, group=None):
        return GroupRecipe.objects.create(group=group or self.group, recipe=recipe, added_by=user)


class CreateAndViewGroupTests(GroupTestCase):
    def test_creating_a_group_makes_you_its_owner_and_first_member(self):
        self.client.force_login(self.outsider)
        response = self.client.post(reverse("groups"), {"name": "  Book   Club ", "description": "Monthly dinners"})
        group = CookbookGroup.objects.get(name="Book Club")
        self.assertRedirects(response, reverse("group", args=[group.id]), fetch_redirect_response=False)
        self.assertEqual(group.owner, self.outsider)
        self.assertEqual(list(group.members.all()), [self.outsider])

    def test_groups_page_lists_only_your_groups(self):
        CookbookGroup.objects.create(name="Someone Else's", owner=self.outsider)
        self.client.force_login(self.member)
        response = self.client.get(reverse("groups"))
        self.assertEqual([g.name for g in response.context["groups"]], ["Family"])

    def test_only_members_can_see_a_group(self):
        url = reverse("group", args=[self.group.id])
        self.client.force_login(self.member)
        self.assertEqual(self.client.get(url).status_code, 200)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.client.logout()
        self.assertTrue(self.client.get(url)["Location"].startswith(reverse("signin")))

    def test_group_pages_stay_under_the_url_prefix(self):
        GroupInvitation.objects.create(group=self.group, invited_by=self.owner, contact="aunt@example.com")
        self.share(self.outsider_public, self.member)
        self.client.force_login(self.owner)
        for url in (reverse("groups"), reverse("group", args=[self.group.id]), reverse("recipe", args=[self.outsider_public.id])):
            html = self.client.get(url).content.decode()
            for attribute in ("href", "src", "action"):
                for value in re.findall(rf'{attribute}="(/[^"]*)"', html):
                    self.assertTrue(value.startswith("/recipes/"), f"{url}: {attribute}={value}")


class InvitationTests(GroupTestCase):
    def invite(self, user, contact):
        self.client.force_login(user)
        self.client.post(reverse("invite", args=[self.group.id]), {"contact": contact})
        return GroupInvitation.objects.latest("created_at")

    def test_any_member_can_invite_by_email_or_phone(self):
        by_email = self.invite(self.member, " Aunt@Example.com ")
        by_phone = self.invite(self.member, "(555) 123-4567")
        anyone = self.invite(self.member, "")
        self.assertEqual([by_email.contact, by_phone.contact, anyone.contact], ["aunt@example.com", "5551234567", ""])
        self.assertEqual(by_email.invited_by, self.member)
        self.assertAlmostEqual(by_email.expires_at, timezone.now() + timedelta(days=14), delta=timedelta(minutes=1))

    def test_rejects_contact_that_is_neither_email_nor_phone(self):
        self.client.force_login(self.member)
        for bad in ("not an email", "12", "aunt@", "+1 555 CALL NOW"):
            response = self.client.post(reverse("invite", args=[self.group.id]), {"contact": bad}, follow=True)
            self.assertContains(response, "Enter", msg_prefix=bad)
        self.assertFalse(GroupInvitation.objects.exists())

    def test_outsiders_cannot_invite(self):
        self.client.force_login(self.outsider)
        response = self.client.post(reverse("invite", args=[self.group.id]), {"contact": "a@example.com"})
        self.assertEqual(response.status_code, 404)
        self.assertFalse(GroupInvitation.objects.exists())

    def test_group_page_offers_email_and_text_links_with_the_invitation(self):
        invitation = self.invite(self.owner, "aunt@example.com")
        texted = self.invite(self.owner, "+1 555 123 4567")
        page = self.client.get(reverse("group", args=[self.group.id])).content.decode()

        link = f"https://www.roscoemoedl.com/recipes/invite/{invitation.token}/"
        self.assertIn(f'value="{link}"', page)
        mailto = unquote(re.search(r'href="(mailto:aunt%40example.com\?[^"]*)"', page).group(1))
        self.assertIn(f"\n{link}\n", mailto)  # On a line of its own, so mail apps make it a link.
        self.assertIn("Join “Family” on Group Cookbook", mailto)
        sms = unquote(re.search(r'href="(sms:%2B15551234567\?&amp;body=[^"]*)"', page).group(1))
        self.assertIn(f"/recipes/invite/{texted.token}/", sms)

    def test_accepting_an_invitation(self):
        invitation = self.invite(self.owner, "otto@example.com")
        url = reverse("accept_invitation", args=[invitation.token])

        # Signed out: the page explains the invitation and asks for sign-in, returning here.
        self.client.logout()
        page = self.client.get(url)
        self.assertContains(page, "Join “Family”")
        self.assertContains(page, f'{reverse("signin")}?next={url.replace("/", "%2F")}')
        self.assertEqual(self.client.post(url).status_code, 200)  # Posting signed out does nothing.
        self.assertFalse(self.group.has_member(self.outsider))

        self.client.force_login(self.outsider)
        response = self.client.post(url)
        self.assertRedirects(response, reverse("group", args=[self.group.id]), fetch_redirect_response=False)
        self.assertTrue(self.group.has_member(self.outsider))
        invitation.refresh_from_db()
        self.assertEqual(invitation.accepted_by, self.outsider)

    def test_an_invitation_works_only_once(self):
        invitation = self.invite(self.owner, "")
        url = reverse("accept_invitation", args=[invitation.token])
        self.client.force_login(self.outsider)
        self.client.post(url)
        stranger = self.user("stranger", "Sam")
        self.client.force_login(stranger)
        self.assertEqual(self.client.get(url).status_code, 410)
        self.assertEqual(self.client.post(url).status_code, 410)
        self.assertFalse(self.group.has_member(stranger))

    def test_expired_revoked_and_made_up_invitations_do_not_work(self):
        invitation = self.invite(self.owner, "")
        invitation.expires_at = timezone.now() - timedelta(seconds=1)
        invitation.save()
        self.client.force_login(self.outsider)
        self.assertContains(self.client.post(reverse("accept_invitation", args=[invitation.token])), "expired", status_code=410)

        revoked = self.invite(self.owner, "")
        self.client.post(reverse("revoke_invitation", args=[self.group.id, revoked.id]))
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.post(reverse("accept_invitation", args=[revoked.token])).status_code, 404)
        self.assertEqual(self.client.get(reverse("accept_invitation", args=["made-up"])).status_code, 404)
        self.assertFalse(self.group.has_member(self.outsider))

    def test_members_already_in_the_group_are_sent_to_it(self):
        invitation = self.invite(self.owner, "")
        self.client.force_login(self.member)
        response = self.client.get(reverse("accept_invitation", args=[invitation.token]))
        self.assertRedirects(response, reverse("group", args=[self.group.id]), fetch_redirect_response=False)
        invitation.refresh_from_db()
        self.assertTrue(invitation.is_usable)  # Not used up.

    def test_only_the_inviter_or_owner_can_revoke(self):
        invitation = self.invite(self.owner, "")
        third = self.user("third", "Tess")
        Membership.objects.create(group=self.group, user=third)
        self.client.force_login(third)
        self.client.post(reverse("revoke_invitation", args=[self.group.id, invitation.id]))
        self.assertTrue(GroupInvitation.objects.filter(id=invitation.id).exists())

        mine = self.invite(self.member, "")
        self.client.force_login(self.owner)
        self.client.post(reverse("revoke_invitation", args=[self.group.id, mine.id]))
        self.assertFalse(GroupInvitation.objects.filter(id=mine.id).exists())


class SharingAndVisibilityTests(GroupTestCase):
    def test_members_see_private_recipes_shared_with_their_group(self):
        self.share(self.member_private, self.member)
        url = reverse("recipe", args=[self.member_private.id])

        self.client.force_login(self.owner)
        page = self.client.get(url)
        self.assertContains(page, "Shared with you through")
        self.assertIn(self.member_private, Recipe.objects.visible_to(self.owner))
        group_page = self.client.get(reverse("group", args=[self.group.id]))
        self.assertContains(group_page, "Max&#x27;s Secret Chili")
        self.assertContains(group_page, "Group only")

        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.client.logout()
        self.assertEqual(self.client.get(url).status_code, 404)
        # Still never public: not on the home page or in search.
        self.client.force_login(self.owner)
        self.assertNotContains(self.client.get(reverse("index")), "Secret Chili")
        self.assertNotContains(self.client.get(reverse("search"), {"q": "chili"}), "Secret Chili")

    def test_group_members_can_save_and_list_a_shared_private_recipe(self):
        self.share(self.member_private, self.member)
        self.client.force_login(self.owner)
        self.client.post(reverse("save_recipe", args=[self.member_private.id]))
        self.client.post(reverse("update_recipe_lists", args=[self.member_private.id]), {"new_list_name": "Faves"})
        self.assertEqual(self.client.get(reverse("saved_recipes")).context["saved_count"], 1)
        self.assertEqual(RecipeList.objects.get(name="Faves").recipes.count(), 1)

    def test_share_your_own_private_recipe_from_its_page(self):
        self.client.force_login(self.member)
        page = self.client.get(reverse("recipe", args=[self.member_private.id]))
        self.assertContains(page, "Share with a group")
        self.client.post(reverse("update_recipe_groups", args=[self.member_private.id]), {"groups": [self.group.id]})
        entry = GroupRecipe.objects.get()
        self.assertEqual((entry.group, entry.recipe, entry.added_by), (self.group, self.member_private, self.member))
        self.assertContains(self.client.get(reverse("recipe", args=[self.member_private.id])), "Only you and members of")

    def test_share_someone_else_s_public_recipe(self):
        self.client.force_login(self.member)
        self.client.post(reverse("update_recipe_groups", args=[self.outsider_public.id]), {"groups": [self.group.id]})
        self.assertTrue(self.group.recipes.filter(id=self.outsider_public.id).exists())

    def test_cannot_share_into_a_group_you_are_not_in(self):
        other_group = CookbookGroup.objects.create(name="Other", owner=self.outsider)
        self.client.force_login(self.member)
        self.client.post(reverse("update_recipe_groups", args=[self.outsider_public.id]), {"groups": [other_group.id]})
        self.assertFalse(GroupRecipe.objects.exists())

    def test_cannot_share_a_recipe_you_cannot_see_or_someone_else_s_shared_private_recipe(self):
        self.client.force_login(self.member)
        response = self.client.post(reverse("update_recipe_groups", args=[self.outsider_private.id]), {"groups": [self.group.id]})
        self.assertEqual(response.status_code, 404)

        # The owner can see Max's private recipe through the group, but can't pass it on to another group.
        self.share(self.member_private, self.member)
        second = CookbookGroup.objects.create(name="Work", owner=self.owner)
        Membership.objects.create(group=second, user=self.owner)
        self.client.force_login(self.owner)
        self.assertContains(self.client.get(reverse("recipe", args=[self.member_private.id])), "only its author can share it")
        self.client.post(reverse("update_recipe_groups", args=[self.member_private.id]), {"groups": [self.group.id, second.id]})
        self.assertEqual(list(self.member_private.groups.all()), [self.group])

    def test_unticking_removes_only_what_you_may_remove(self):
        self.share(self.outsider_public, self.member)
        third = self.user("third", "Tess")
        Membership.objects.create(group=self.group, user=third)

        # Tess didn't add it, didn't write it, and doesn't own the group: it's locked for her.
        self.client.force_login(third)
        page = self.client.get(reverse("recipe", args=[self.outsider_public.id]))
        self.assertContains(page, "added by someone else")
        self.client.post(reverse("update_recipe_groups", args=[self.outsider_public.id]), {})
        self.assertTrue(GroupRecipe.objects.exists())

        # The owner may take it out.
        self.client.force_login(self.owner)
        self.client.post(reverse("update_recipe_groups", args=[self.outsider_public.id]), {})
        self.assertFalse(GroupRecipe.objects.exists())

    def test_remove_from_the_group_page(self):
        self.share(self.outsider_public, self.member)
        self.client.force_login(self.member)
        self.client.post(reverse("remove_group_recipe", args=[self.group.id, self.outsider_public.id]))
        self.assertFalse(GroupRecipe.objects.exists())

    def test_share_with_groups_when_creating_a_recipe(self):
        self.client.force_login(self.member)
        form_page = self.client.get(reverse("new_recipe"))
        self.assertContains(form_page, "Share with your groups")
        self.client.post(reverse("new_recipe"), recipe_post([("Cook.", "")], is_public=None, groups=[self.group.id]))
        recipe = Recipe.objects.get(title="Weeknight Chili")
        self.assertEqual(list(recipe.groups.all()), [self.group])

        # Editing can take it out again.
        self.client.post(reverse("edit_recipe", args=[recipe.id]), recipe_post([("Cook.", "")], is_public=None))
        self.assertFalse(recipe.groups.exists())


class MembershipManagementTests(GroupTestCase):
    def test_leaving_unshares_the_recipes_you_wrote(self):
        self.share(self.member_private, self.member)
        self.share(self.outsider_public, self.member)
        self.client.force_login(self.member)
        response = self.client.post(reverse("leave_group", args=[self.group.id]))
        self.assertRedirects(response, reverse("groups"), fetch_redirect_response=False)
        self.assertFalse(self.group.has_member(self.member))
        self.assertEqual(list(self.group.recipes.all()), [self.outsider_public])
        self.assertNotIn(self.member_private, Recipe.objects.visible_to(self.owner))

    def test_the_owner_cannot_leave(self):
        self.client.force_login(self.owner)
        self.client.post(reverse("leave_group", args=[self.group.id]))
        self.assertTrue(self.group.has_member(self.owner))

    def test_owner_can_remove_members_but_members_cannot(self):
        third = self.user("third", "Tess")
        Membership.objects.create(group=self.group, user=third)

        self.client.force_login(self.member)
        self.client.post(reverse("remove_member", args=[self.group.id, third.id]))
        self.assertTrue(self.group.has_member(third))

        self.client.force_login(self.owner)
        self.client.post(reverse("remove_member", args=[self.group.id, third.id]))
        self.assertFalse(self.group.has_member(third))
        self.client.post(reverse("remove_member", args=[self.group.id, self.owner.id]))
        self.assertTrue(self.group.has_member(self.owner))

    def test_only_the_owner_can_rename_or_delete(self):
        self.client.force_login(self.member)
        self.client.post(reverse("edit_group", args=[self.group.id]), {"name": "Mine"})
        self.client.post(reverse("delete_group", args=[self.group.id]))
        self.group.refresh_from_db()
        self.assertEqual(self.group.name, "Family")

        self.client.force_login(self.owner)
        self.client.post(reverse("edit_group", args=[self.group.id]), {"name": "The Family", "description": "Since 1950"})
        self.group.refresh_from_db()
        self.assertEqual((self.group.name, self.group.description), ("The Family", "Since 1950"))

        self.share(self.member_private, self.member)
        response = self.client.post(reverse("delete_group", args=[self.group.id]))
        self.assertRedirects(response, reverse("groups"), fetch_redirect_response=False)
        self.assertFalse(CookbookGroup.objects.exists())
        self.assertTrue(Recipe.objects.filter(id=self.member_private.id).exists())  # Recipes stay.
