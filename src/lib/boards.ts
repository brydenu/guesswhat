import { supabase } from './supabase';

/**
 * Duplicates any accessible board (yours, a friend's, or public) into a new private board owned by currentUserId.
 * Returns the newly created board ID.
 */
export async function cloneBoard(sourceBoardId: number, currentUserId: string): Promise<number> {
  const { data: source, error: fetchError } = await supabase
    .from('boards')
    .select('id, title, description, cover_image_id, board_images ( image_id, position )')
    .eq('id', sourceBoardId)
    .maybeSingle();

  if (fetchError || !source) {
    throw new Error(fetchError?.message ?? 'Board not found or no longer accessible.');
  }

  const orderedItems = [
    ...((source.board_images ?? []) as Array<{ image_id: number; position: number }>),
  ].sort((a, b) => a.position - b.position);

  const suffix = ' (Copy)';
  const baseTitle = source.title.trim();
  const nextTitle =
    baseTitle.length + suffix.length <= 80
      ? `${baseTitle}${suffix}`
      : `${baseTitle.slice(0, 80 - suffix.length).trimEnd()}${suffix}`;

  const validImageIds = new Set(orderedItems.map((i) => i.image_id));
  const coverImageId =
    source.cover_image_id && validImageIds.has(source.cover_image_id)
      ? source.cover_image_id
      : orderedItems[0]?.image_id ?? null;

  const { data: created, error: createError } = await supabase
    .from('boards')
    .insert({
      owner_id: currentUserId,
      title: nextTitle,
      description: source.description,
      visibility: 'private',
      cover_image_id: coverImageId,
    })
    .select('id')
    .single();

  if (createError || !created) {
    throw new Error(createError?.message ?? 'Failed to create cloned board.');
  }

  if (orderedItems.length > 0) {
    const rows = orderedItems.map((item, idx) => ({
      board_id: created.id,
      image_id: item.image_id,
      position: idx,
    }));

    const { error: insertImagesErr } = await supabase.from('board_images').insert(rows);
    if (insertImagesErr) {
      // Clean up empty board if image copy fails
      await supabase.from('boards').delete().eq('id', created.id);
      throw new Error(insertImagesErr.message);
    }
  }

  return created.id;
}
