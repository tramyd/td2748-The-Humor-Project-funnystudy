do $$
declare
  source_id bigint;
  source_study public.studies%rowtype;
  duplicate_id bigint;
  duplicate_slug text;
begin
  foreach source_id in array array[117::bigint, 120::bigint, 122::bigint] loop
    select * into source_study
    from public.studies
    where id = source_id;

    if not found then
      raise exception 'Source study % does not exist', source_id;
    end if;

    if not exists (
      select 1
      from public.study_caption_mappings
      where study_id = source_id
    ) then
      raise exception 'Source study % has no caption mappings', source_id;
    end if;

    duplicate_slug := format('redo-of-study-%s-20261127', source_id);

    select id into duplicate_id
    from public.studies
    where slug = duplicate_slug;

    if duplicate_id is null then
      insert into public.studies (
        slug,
        description,
        is_private,
        start_datetime_utc,
        end_datetime_utc
      )
      values (
        duplicate_slug,
        format('Redo of Study %s', source_id),
        false,
        null,
        null
      )
      returning id into duplicate_id;
    elsif not exists (
      select 1
      from public.studies
      where id = duplicate_id
        and description = format('Redo of Study %s', source_id)
        and is_private = false
        and start_datetime_utc is null
        and end_datetime_utc is null
    ) then
      raise exception 'Duplicate slug % is already used by another study', duplicate_slug;
    end if;

    insert into public.study_caption_mappings (study_id, caption_id)
    select duplicate_id, source_mapping.caption_id
    from public.study_caption_mappings source_mapping
    where source_mapping.study_id = source_id
      and not exists (
        select 1
        from public.study_caption_mappings duplicate_mapping
        where duplicate_mapping.study_id = duplicate_id
          and duplicate_mapping.caption_id = source_mapping.caption_id
      );

    if not exists (
      select 1
      from public.study_caption_mappings
      where study_id = duplicate_id
    ) then
      raise exception 'No caption mappings were copied for source study %', source_id;
    end if;
  end loop;
end;
$$;
