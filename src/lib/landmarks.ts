import { supabase } from './supabase';

// Senior-scoped named GPS points — see SHINE-tracker/GPS.md. Named right
// after a recording is stopped (caregiver or senior side), labeling that
// recording's own start/end coordinate.
export async function createLandmark(seniorId: string, lat: number, lng: number, name: string) {
  const { data, error } = await supabase
    .from('landmarks')
    .insert({ senior_id: seniorId, lat, lng, name })
    .select('id')
    .single();
  if (error || !data) throw new Error(error?.message ?? 'Could not save landmark');
  return data.id as string;
}

export async function attachLandmarksToRecording(recordingId: string, startLandmarkId: string, destinationLandmarkId: string) {
  const { error } = await supabase
    .from('route_recordings')
    .update({ start_landmark_id: startLandmarkId, destination_landmark_id: destinationLandmarkId })
    .eq('id', recordingId);
  if (error) throw new Error(error.message);
}
