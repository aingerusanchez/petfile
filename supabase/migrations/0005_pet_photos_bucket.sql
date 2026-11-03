-- A private bucket for the one photo a pet has: its avatar.
--
-- **Why private, and why the column holds a path.** The project's posture is
-- that data is protected by RLS and not by hiding it, so a public bucket —
-- where anyone holding the URL can fetch the object forever — would be the one
-- place that contradicts it. The bucket is therefore private, `pets.photo_url`
-- stores the **object path** rather than a URL, and the app signs a short-lived
-- URL when it renders the image. The column name is inherited from the initial
-- schema and is now half a lie; renaming it would break nothing today but is
-- not worth a migration until something else touches the table.
--
-- **Why one object per pet.** The path is `<pet_id>/avatar.<ext>`, so a new
-- photo replaces the old one instead of accumulating orphans nobody will ever
-- look at. `upsert: true` on the client side is what makes that a replace.
--
-- All four policies read ownership from `pet_owners`, the same join table the
-- `pets` policies use, so sharing a pet with a second tutor gives them the
-- photo too.
--
-- **It did not come for free, and that half of this paragraph used to say it
-- would.** The claim was "without touching storage", and sharing cost four
-- `alter policy` here, in `0009_role_aware_policies.sql`. The reason is the
-- `exists` written out four times below: every other membership test in the
-- schema goes through `is_pet_owner`, so a migration that rewrote that
-- function's fifteen callers to ask *which role* would have rewritten fifteen
-- of nineteen and left the photo asking only *whether a row exists* — a
-- granted `relative` able to replace or delete the dog's picture. Inlining
-- the test was not wrong in `0001`'s world, where membership was the only
-- question; it is just invisible to a search for the function's name. Read
-- `0009` for the four predicates that are in force today.

insert into storage.buckets (id, name, public)
values ('pet-photos', 'pet-photos', false)
on conflict (id) do nothing;

-- The first path segment is the pet's id: `storage.foldername(name)` splits the
-- object name on "/" and returns the folder parts, so `[1]` is that id.
create policy "pet photos readable by their owners"
  on storage.objects for select
  using (
    bucket_id = 'pet-photos'
    and exists (
      select 1
      from public.pet_owners po
      where po.user_id = auth.uid()
        and po.pet_id::text = (storage.foldername(name))[1]
    )
  );

-- INSERT and UPDATE are separate policies in Postgres, and an upsert needs
-- both: the first write inserts, every later one updates the same object.
create policy "pet photos writable by their owners"
  on storage.objects for insert
  with check (
    bucket_id = 'pet-photos'
    and exists (
      select 1
      from public.pet_owners po
      where po.user_id = auth.uid()
        and po.pet_id::text = (storage.foldername(name))[1]
    )
  );

create policy "pet photos replaceable by their owners"
  on storage.objects for update
  using (
    bucket_id = 'pet-photos'
    and exists (
      select 1
      from public.pet_owners po
      where po.user_id = auth.uid()
        and po.pet_id::text = (storage.foldername(name))[1]
    )
  )
  with check (
    bucket_id = 'pet-photos'
    and exists (
      select 1
      from public.pet_owners po
      where po.user_id = auth.uid()
        and po.pet_id::text = (storage.foldername(name))[1]
    )
  );

-- Removing the photo is part of editing it: a tutor who picked the wrong image
-- must be able to end up with no image rather than a worse one.
create policy "pet photos deletable by their owners"
  on storage.objects for delete
  using (
    bucket_id = 'pet-photos'
    and exists (
      select 1
      from public.pet_owners po
      where po.user_id = auth.uid()
        and po.pet_id::text = (storage.foldername(name))[1]
    )
  );
