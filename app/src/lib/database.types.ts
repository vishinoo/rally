
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "achievements": {
                  Row: {
                    "description": string,"icon": string,"id": string,"name": string,"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "description": string,"icon"?: string,"id"?: string,"name": string,"slug": string
                  }
                  Update: {
                    "description"?: string,"icon"?: string,"id"?: string,"name"?: string,"slug"?: string
                  }
                  Relationships: [
                    
                  ]
                },"activity_events": {
                  Row: {
                    "actor_id": string,"created_at": string,"id": string,"payload": NonNullable<Json>,"room_id": string | null,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"created_at"?: string,"id"?: string,"payload"?: NonNullable<Json>,"room_id"?: string | null,"type": string
                  }
                  Update: {
                    "actor_id"?: string,"created_at"?: string,"id"?: string,"payload"?: NonNullable<Json>,"room_id"?: string | null,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "activity_events_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    }
                  ]
                },"analytics_events": {
                  Row: {
                    "id": number,"name": string,"occurred_at": string,"props": NonNullable<Json>,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"name": string,"occurred_at"?: string,"props"?: NonNullable<Json>,"user_id"?: string | null
                  }
                  Update: {
                    "id"?: never,"name"?: string,"occurred_at"?: string,"props"?: NonNullable<Json>,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "analytics_events_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"challenge_categories": {
                  Row: {
                    "domain": string,"id": string,"is_active": boolean,"name": string,"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "domain"?: string,"id"?: string,"is_active"?: boolean,"name": string,"slug": string
                  }
                  Update: {
                    "domain"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"slug"?: string
                  }
                  Relationships: [
                    
                  ]
                },"challenge_logs": {
                  Row: {
                    "amount": number,"challenge_id": string,"created_at": string,"id": string,"note": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"challenge_id": string,"created_at"?: string,"id"?: string,"note"?: string,"user_id": string
                  }
                  Update: {
                    "amount"?: number,"challenge_id"?: string,"created_at"?: string,"id"?: string,"note"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "challenge_logs_challenge_id_fkey"
      columns: ["challenge_id"]
isOneToOne: false
      referencedRelation: "challenges"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "challenge_logs_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"challenge_participants": {
                  Row: {
                    "challenge_id": string,"completed_at": string | null,"invited_by": string | null,"points_delta": number | null,"responded_at": string | null,"status": Database["public"]['Enums']["participant_status"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "challenge_id": string,"completed_at"?: string | null,"invited_by"?: string | null,"points_delta"?: number | null,"responded_at"?: string | null,"status"?: Database["public"]['Enums']["participant_status"],"user_id": string
                  }
                  Update: {
                    "challenge_id"?: string,"completed_at"?: string | null,"invited_by"?: string | null,"points_delta"?: number | null,"responded_at"?: string | null,"status"?: Database["public"]['Enums']["participant_status"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "challenge_participants_challenge_id_fkey"
      columns: ["challenge_id"]
isOneToOne: false
      referencedRelation: "challenges"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "challenge_participants_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "challenge_participants_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"challenge_submissions": {
                  Row: {
                    "body": string,"challenge_id": string,"created_at": string,"decided_at": string | null,"id": string,"image_path": string | null,"user_id": string,"verdict": Database["public"]['Enums']["submission_verdict"]
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string,"challenge_id": string,"created_at"?: string,"decided_at"?: string | null,"id"?: string,"image_path"?: string | null,"user_id": string,"verdict"?: Database["public"]['Enums']["submission_verdict"]
                  }
                  Update: {
                    "body"?: string,"challenge_id"?: string,"created_at"?: string,"decided_at"?: string | null,"id"?: string,"image_path"?: string | null,"user_id"?: string,"verdict"?: Database["public"]['Enums']["submission_verdict"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "challenge_submissions_challenge_id_fkey"
      columns: ["challenge_id"]
isOneToOne: false
      referencedRelation: "challenges"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "challenge_submissions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"challenge_votes": {
                  Row: {
                    "approve": boolean,"created_at": string,"submission_id": string,"voter_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approve": boolean,"created_at"?: string,"submission_id": string,"voter_id": string
                  }
                  Update: {
                    "approve"?: boolean,"created_at"?: string,"submission_id"?: string,"voter_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "challenge_votes_submission_id_fkey"
      columns: ["submission_id"]
isOneToOne: false
      referencedRelation: "challenge_submissions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "challenge_votes_voter_id_fkey"
      columns: ["voter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"challenges": {
                  Row: {
                    "at_stake": boolean,"category_id": string,"created_at": string,"creator_id": string,"deadline": string,"description": string,"format": Database["public"]['Enums']["challenge_format"],"id": string,"metric": Database["public"]['Enums']["challenge_metric"],"reward_points": number,"room_id": string | null,"settled_at": string | null,"starts_at": string,"status": Database["public"]['Enums']["challenge_status"],"target": number | null,"title": string,"unit": string | null,"verification": Database["public"]['Enums']["verification_method"],"vote_threshold": number
                  }
                  ComputedFields: never
                  Insert: {
                    "at_stake"?: boolean,"category_id": string,"created_at"?: string,"creator_id": string,"deadline": string,"description"?: string,"format"?: Database["public"]['Enums']["challenge_format"],"id"?: string,"metric"?: Database["public"]['Enums']["challenge_metric"],"reward_points"?: number,"room_id"?: string | null,"settled_at"?: string | null,"starts_at"?: string,"status"?: Database["public"]['Enums']["challenge_status"],"target"?: number | null,"title": string,"unit"?: string | null,"verification"?: Database["public"]['Enums']["verification_method"],"vote_threshold"?: number
                  }
                  Update: {
                    "at_stake"?: boolean,"category_id"?: string,"created_at"?: string,"creator_id"?: string,"deadline"?: string,"description"?: string,"format"?: Database["public"]['Enums']["challenge_format"],"id"?: string,"metric"?: Database["public"]['Enums']["challenge_metric"],"reward_points"?: number,"room_id"?: string | null,"settled_at"?: string | null,"starts_at"?: string,"status"?: Database["public"]['Enums']["challenge_status"],"target"?: number | null,"title"?: string,"unit"?: string | null,"verification"?: Database["public"]['Enums']["verification_method"],"vote_threshold"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "challenges_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "challenge_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "challenges_creator_id_fkey"
      columns: ["creator_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "challenges_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    }
                  ]
                },"focus_participants": {
                  Row: {
                    "clip_frames": number | null,"clip_path": string | null,"completed_goal": boolean | null,"film_opt_in": boolean,"finalized_at": string | null,"focused_seconds": number,"goal_resolved_at": string | null,"goal_status": string | null,"joined_at": string,"left_at": string | null,"lock_blocked_count": number | null,"lock_broken_at": string | null,"lock_broken_reason": string | null,"lock_scope": string | null,"objective": string,"phone_away_at": string | null,"phone_away_kept": boolean | null,"phone_away_mode": Database["public"]['Enums']["phone_away_mode"] | null,"reported_at": string | null,"session_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clip_frames"?: number | null,"clip_path"?: string | null,"completed_goal"?: boolean | null,"film_opt_in"?: boolean,"finalized_at"?: string | null,"focused_seconds"?: number,"goal_resolved_at"?: string | null,"goal_status"?: string | null,"joined_at"?: string,"left_at"?: string | null,"lock_blocked_count"?: number | null,"lock_broken_at"?: string | null,"lock_broken_reason"?: string | null,"lock_scope"?: string | null,"objective"?: string,"phone_away_at"?: string | null,"phone_away_kept"?: boolean | null,"phone_away_mode"?: Database["public"]['Enums']["phone_away_mode"] | null,"reported_at"?: string | null,"session_id": string,"user_id": string
                  }
                  Update: {
                    "clip_frames"?: number | null,"clip_path"?: string | null,"completed_goal"?: boolean | null,"film_opt_in"?: boolean,"finalized_at"?: string | null,"focused_seconds"?: number,"goal_resolved_at"?: string | null,"goal_status"?: string | null,"joined_at"?: string,"left_at"?: string | null,"lock_blocked_count"?: number | null,"lock_broken_at"?: string | null,"lock_broken_reason"?: string | null,"lock_scope"?: string | null,"objective"?: string,"phone_away_at"?: string | null,"phone_away_kept"?: boolean | null,"phone_away_mode"?: Database["public"]['Enums']["phone_away_mode"] | null,"reported_at"?: string | null,"session_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "focus_participants_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "focus_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "focus_participants_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"focus_sessions": {
                  Row: {
                    "break_ends_at": string,"break_seconds": number,"completed_at": string | null,"created_at": string,"created_by": string,"duration_seconds": number,"ends_at": string,"id": string,"lockin_id": string,"objective": string,"room_id": string | null,"sequence_no": number,"starts_at": string,"status": Database["public"]['Enums']["session_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "break_ends_at": string,"break_seconds"?: number,"completed_at"?: string | null,"created_at"?: string,"created_by": string,"duration_seconds": number,"ends_at": string,"id"?: string,"lockin_id"?: string,"objective"?: string,"room_id"?: string | null,"sequence_no"?: number,"starts_at"?: string,"status"?: Database["public"]['Enums']["session_status"]
                  }
                  Update: {
                    "break_ends_at"?: string,"break_seconds"?: number,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string,"duration_seconds"?: number,"ends_at"?: string,"id"?: string,"lockin_id"?: string,"objective"?: string,"room_id"?: string | null,"sequence_no"?: number,"starts_at"?: string,"status"?: Database["public"]['Enums']["session_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "focus_sessions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "focus_sessions_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    }
                  ]
                },"friendships": {
                  Row: {
                    "addressee_id": string,"created_at": string,"id": string,"requester_id": string,"responded_at": string | null,"status": Database["public"]['Enums']["friendship_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "addressee_id": string,"created_at"?: string,"id"?: string,"requester_id": string,"responded_at"?: string | null,"status"?: Database["public"]['Enums']["friendship_status"]
                  }
                  Update: {
                    "addressee_id"?: string,"created_at"?: string,"id"?: string,"requester_id"?: string,"responded_at"?: string | null,"status"?: Database["public"]['Enums']["friendship_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "friendships_addressee_id_fkey"
      columns: ["addressee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friendships_requester_id_fkey"
      columns: ["requester_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"goal_confirmations": {
                  Row: {
                    "approve": boolean,"created_at": string,"session_id": string,"user_id": string,"voter_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approve": boolean,"created_at"?: string,"session_id": string,"user_id": string,"voter_id": string
                  }
                  Update: {
                    "approve"?: boolean,"created_at"?: string,"session_id"?: string,"user_id"?: string,"voter_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "goal_confirmations_session_id_user_id_fkey"
      columns: ["session_id","user_id"]
isOneToOne: false
      referencedRelation: "focus_participants"
      referencedColumns: ["session_id","user_id"]
    },{
      foreignKeyName: "goal_confirmations_voter_id_fkey"
      columns: ["voter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"id": string,"payload": NonNullable<Json>,"read_at": string | null,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"id"?: string,"payload"?: NonNullable<Json>,"read_at"?: string | null,"type": string,"user_id": string
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"id"?: string,"payload"?: NonNullable<Json>,"read_at"?: string | null,"type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"point_transactions": {
                  Row: {
                    "amount": number,"created_at": string,"id": string,"reason": string,"source_key": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"id"?: string,"reason": string,"source_key": string,"user_id": string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"id"?: string,"reason"?: string,"source_key"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "point_transactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"bio": string,"challenges_completed": number,"challenges_failed": number,"created_at": string,"current_streak": number,"display_name": string,"id": string,"institution": string | null,"interests": (string)[],"is_admin": boolean,"last_study_date": string | null,"longest_streak": number,"onboarded_at": string | null,"recap_opt_in": boolean,"sessions_completed": number,"timezone": string,"total_focus_seconds": number,"total_points": number,"updated_at": string,"username": string,"weekly_goal_minutes": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"bio"?: string,"challenges_completed"?: number,"challenges_failed"?: number,"created_at"?: string,"current_streak"?: number,"display_name"?: string,"id": string,"institution"?: string | null,"interests"?: (string)[],"is_admin"?: boolean,"last_study_date"?: string | null,"longest_streak"?: number,"onboarded_at"?: string | null,"recap_opt_in"?: boolean,"sessions_completed"?: number,"timezone"?: string,"total_focus_seconds"?: number,"total_points"?: number,"updated_at"?: string,"username": string,"weekly_goal_minutes"?: number | null
                  }
                  Update: {
                    "avatar_path"?: string | null,"bio"?: string,"challenges_completed"?: number,"challenges_failed"?: number,"created_at"?: string,"current_streak"?: number,"display_name"?: string,"id"?: string,"institution"?: string | null,"interests"?: (string)[],"is_admin"?: boolean,"last_study_date"?: string | null,"longest_streak"?: number,"onboarded_at"?: string | null,"recap_opt_in"?: boolean,"sessions_completed"?: number,"timezone"?: string,"total_focus_seconds"?: number,"total_points"?: number,"updated_at"?: string,"username"?: string,"weekly_goal_minutes"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"push_tokens": {
                  Row: {
                    "platform": string,"token": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "platform"?: string,"token": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "platform"?: string,"token"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"recaps": {
                  Row: {
                    "created_at": string,"created_by": string,"focus_seconds": number,"id": string,"lockin_id": string,"people": number,"room_id": string | null,"shared_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"focus_seconds": number,"id"?: string,"lockin_id": string,"people": number,"room_id"?: string | null,"shared_to"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"focus_seconds"?: number,"id"?: string,"lockin_id"?: string,"people"?: number,"room_id"?: string | null,"shared_to"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "recaps_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recaps_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    }
                  ]
                },"room_invites": {
                  Row: {
                    "accepted_at": string | null,"created_at": string,"id": string,"invitee_id": string,"inviter_id": string,"room_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_at"?: string,"id"?: string,"invitee_id": string,"inviter_id": string,"room_id": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_at"?: string,"id"?: string,"invitee_id"?: string,"inviter_id"?: string,"room_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "room_invites_invitee_id_fkey"
      columns: ["invitee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "room_invites_inviter_id_fkey"
      columns: ["inviter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "room_invites_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    }
                  ]
                },"room_members": {
                  Row: {
                    "banned_at": string | null,"is_favourite": boolean,"joined_at": string,"role": Database["public"]['Enums']["room_role"],"room_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "banned_at"?: string | null,"is_favourite"?: boolean,"joined_at"?: string,"role"?: Database["public"]['Enums']["room_role"],"room_id": string,"user_id": string
                  }
                  Update: {
                    "banned_at"?: string | null,"is_favourite"?: boolean,"joined_at"?: string,"role"?: Database["public"]['Enums']["room_role"],"room_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "room_members_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "room_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"room_messages": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"kind": string,"room_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"kind"?: string,"room_id": string,"user_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"room_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "room_messages_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "room_messages_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"rooms": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"default_duration_seconds": number,"description": string,"goal_confirmation": string,"id": string,"invite_code": string,"lock_policy": string,"name": string,"owner_id": string,"rules": string,"theme": string,"updated_at": string,"visibility": Database["public"]['Enums']["room_visibility"],"weekly_goal_minutes": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"default_duration_seconds"?: number,"description"?: string,"goal_confirmation"?: string,"id"?: string,"invite_code"?: string,"lock_policy"?: string,"name": string,"owner_id": string,"rules"?: string,"theme"?: string,"updated_at"?: string,"visibility"?: Database["public"]['Enums']["room_visibility"],"weekly_goal_minutes"?: number | null
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"default_duration_seconds"?: number,"description"?: string,"goal_confirmation"?: string,"id"?: string,"invite_code"?: string,"lock_policy"?: string,"name"?: string,"owner_id"?: string,"rules"?: string,"theme"?: string,"updated_at"?: string,"visibility"?: Database["public"]['Enums']["room_visibility"],"weekly_goal_minutes"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "rooms_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"study_goals": {
                  Row: {
                    "created_at": string,"done_at": string | null,"id": string,"session_id": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"done_at"?: string | null,"id"?: string,"session_id"?: string | null,"title": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"done_at"?: string | null,"id"?: string,"session_id"?: string | null,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "study_goals_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "focus_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "study_goals_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_achievements": {
                  Row: {
                    "achievement_id": string,"earned_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "achievement_id": string,"earned_at"?: string,"user_id": string
                  }
                  Update: {
                    "achievement_id"?: string,"earned_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_achievements_achievement_id_fkey"
      columns: ["achievement_id"]
isOneToOne: false
      referencedRelation: "achievements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_achievements_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "_t_as":
{ Args: { "p_user": string }; Returns: undefined
                           },
"_t_reset":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"_t_user":
{ Args: { "p_email": string,"p_username": string }; Returns: string
                           },
"add_member_internal":
{ Args: { "p_room": string,"p_user": string }; Returns: boolean
                           },
"add_participant_internal":
{ Args: { "p_objective": string,"p_session": string,"p_user": string }; Returns: undefined
                           },
"admin_analytics":
{ Args: { "p_days"?: number }; Returns: Json
                           },
"advance_session":
{ Args: { "p_session": string }; Returns: {
              "break_ends_at": string,
"break_seconds": number,
"completed_at": string | null,
"created_at": string,
"created_by": string,
"duration_seconds": number,
"ends_at": string,
"id": string,
"lockin_id": string,
"objective": string,
"room_id": string | null,
"sequence_no": number,
"starts_at": string,
"status": Database["public"]['Enums']["session_status"]
            }
                          SetofOptions: {
        from: "*"
        to: "focus_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"approve_submission_internal":
{ Args: { "p_submission": string }; Returns: undefined
                           },
"archive_room":
{ Args: { "p_room": string }; Returns: undefined
                           },
"are_friends":
{ Args: { "a": string,"b": string }; Returns: boolean
                           },
"auto_complete_measured":
{ Args: { "p_challenge"?: string }; Returns: number
                           },
"available_points":
{ Args: { "p_user": string }; Returns: number
                           },
"award_points":
{ Args: { "p_amount": number,"p_reason": string,"p_source_key": string,"p_user": string }; Returns: boolean
                           },
"befriend_by_username":
{ Args: { "p_username": string }; Returns: {
              "addressee_id": string,
"created_at": string,
"id": string,
"requester_id": string,
"responded_at": string | null,
"status": Database["public"]['Enums']["friendship_status"]
            }
                          SetofOptions: {
        from: "*"
        to: "friendships"
        isOneToOne: true
        isSetofReturn: false
      } },
"can_view_room":
{ Args: { "p_room": string }; Returns: boolean
                           },
"cancel_challenge":
{ Args: { "p_challenge": string }; Returns: undefined
                           },
"cancel_session":
{ Args: { "p_session": string }; Returns: undefined
                           },
"cast_vote":
{ Args: { "p_approve": boolean,"p_submission": string }; Returns: Json
                           },
"challenge_board":
{ Args: { "p_challenge": string }; Returns: {
              "points_delta": number,"progress": number,"required": number,"status": Database["public"]['Enums']["participant_status"],"user_id": string
            }[]
                           },
"challenge_measured_success":
{ Args: { "p_challenge": string,"p_user": string }; Returns: boolean
                           },
"challenge_progress":
{ Args: { "p_challenge": string,"p_user": string }; Returns: number
                           },
"challenge_required_days":
{ Args: { "p_challenge": string,"p_user": string }; Returns: number
                           },
"check_achievements":
{ Args: { "p_user": string }; Returns: undefined
                           },
"clear_clip":
{ Args: { "p_session": string,"p_user": string }; Returns: undefined
                           },
"close_due_sessions":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"confirm_goal":
{ Args: { "p_approve": boolean,"p_session": string,"p_user": string }; Returns: Json
                           },
"create_challenge":
{ Args: { "p_at_stake"?: boolean,"p_category": string,"p_deadline": string,"p_description": string,"p_format": Database["public"]['Enums']["challenge_format"],"p_invitees"?: (string)[],"p_metric": Database["public"]['Enums']["challenge_metric"],"p_reward_points": number,"p_room"?: string,"p_starts_at"?: string,"p_target": number,"p_title": string,"p_unit"?: string,"p_verification": Database["public"]['Enums']["verification_method"],"p_vote_threshold"?: number }; Returns: {
              "at_stake": boolean,
"category_id": string,
"created_at": string,
"creator_id": string,
"deadline": string,
"description": string,
"format": Database["public"]['Enums']["challenge_format"],
"id": string,
"metric": Database["public"]['Enums']["challenge_metric"],
"reward_points": number,
"room_id": string | null,
"settled_at": string | null,
"starts_at": string,
"status": Database["public"]['Enums']["challenge_status"],
"target": number | null,
"title": string,
"unit": string | null,
"verification": Database["public"]['Enums']["verification_method"],
"vote_threshold": number
            }
                          SetofOptions: {
        from: "*"
        to: "challenges"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_room":
{ Args: { "p_default_duration"?: number,"p_description"?: string,"p_name": string,"p_rules"?: string,"p_theme"?: string,"p_visibility"?: Database["public"]['Enums']["room_visibility"] }; Returns: {
              "archived_at": string | null,
"created_at": string,
"default_duration_seconds": number,
"description": string,
"goal_confirmation": string,
"id": string,
"invite_code": string,
"lock_policy": string,
"name": string,
"owner_id": string,
"rules": string,
"theme": string,
"updated_at": string,
"visibility": Database["public"]['Enums']["room_visibility"],
"weekly_goal_minutes": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "rooms"
        isOneToOne: true
        isSetofReturn: false
      } },
"eligible_voter_count":
{ Args: { "p_submission": string }; Returns: number
                           },
"expire_challenges":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"expired_clips":
{ Args: Record<PropertyKey, never>; Returns: {
              "clip_path": string,"session_id": string,"user_id": string
            }[]
                           },
"finalize_participant":
{ Args: { "p_session": string,"p_user": string }; Returns: undefined
                           },
"friends_overview":
{ Args: Record<PropertyKey, never>; Returns: {
              "avatar_path": string,"current_streak": number,"display_name": string,"room_id": string,"room_name": string,"session_ends_at": string,"studying": boolean,"user_id": string,"username": string,"week_minutes": number
            }[]
                           },
"get_room_state":
{ Args: { "p_room": string }; Returns: Json
                           },
"goal_threshold":
{ Args: { "p_others": number }; Returns: number
                           },
"grant_achievement":
{ Args: { "p_slug": string,"p_user": string }; Returns: undefined
                           },
"invite_to_room":
{ Args: { "p_room": string,"p_user": string }; Returns: undefined
                           },
"is_challenge_member":
{ Args: { "p_challenge": string,"p_user"?: string }; Returns: boolean
                           },
"is_room_member":
{ Args: { "p_room": string,"p_user"?: string }; Returns: boolean
                           },
"join_challenge":
{ Args: { "p_challenge": string }; Returns: undefined
                           },
"join_public_room":
{ Args: { "p_room": string }; Returns: {
              "archived_at": string | null,
"created_at": string,
"default_duration_seconds": number,
"description": string,
"goal_confirmation": string,
"id": string,
"invite_code": string,
"lock_policy": string,
"name": string,
"owner_id": string,
"rules": string,
"theme": string,
"updated_at": string,
"visibility": Database["public"]['Enums']["room_visibility"],
"weekly_goal_minutes": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "rooms"
        isOneToOne: true
        isSetofReturn: false
      } },
"join_room_by_code":
{ Args: { "p_code": string }; Returns: {
              "archived_at": string | null,
"created_at": string,
"default_duration_seconds": number,
"description": string,
"goal_confirmation": string,
"id": string,
"invite_code": string,
"lock_policy": string,
"name": string,
"owner_id": string,
"rules": string,
"theme": string,
"updated_at": string,
"visibility": Database["public"]['Enums']["room_visibility"],
"weekly_goal_minutes": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "rooms"
        isOneToOne: true
        isSetofReturn: false
      } },
"join_session":
{ Args: { "p_objective"?: string,"p_session": string }; Returns: {
              "break_ends_at": string,
"break_seconds": number,
"completed_at": string | null,
"created_at": string,
"created_by": string,
"duration_seconds": number,
"ends_at": string,
"id": string,
"lockin_id": string,
"objective": string,
"room_id": string | null,
"sequence_no": number,
"starts_at": string,
"status": Database["public"]['Enums']["session_status"]
            }
                          SetofOptions: {
        from: "*"
        to: "focus_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"leaderboard":
{ Args: { "p_period": string,"p_room"?: string,"p_scope": string }; Returns: {
              "avatar_path": string,"challenges": number,"display_name": string,"focus_seconds": number,"points": number,"rank": number,"sessions": number,"streak": number,"user_id": string,"username": string
            }[]
                           },
"leave_room":
{ Args: { "p_room": string }; Returns: undefined
                           },
"leave_session":
{ Args: { "p_session": string }; Returns: undefined
                           },
"log_activity":
{ Args: { "p_actor": string,"p_payload"?: Json,"p_room": string,"p_type": string }; Returns: undefined
                           },
"log_challenge_progress":
{ Args: { "p_amount": number,"p_challenge": string,"p_note"?: string }; Returns: number
                           },
"log_recap":
{ Args: { "p_focus_seconds": number,"p_lockin": string,"p_people": number,"p_shared_to"?: string }; Returns: {
              "created_at": string,
"created_by": string,
"focus_seconds": number,
"id": string,
"lockin_id": string,
"people": number,
"room_id": string | null,
"shared_to": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "recaps"
        isOneToOne: true
        isSetofReturn: false
      } },
"mark_notifications_read":
{ Args: { "p_ids"?: (string)[] }; Returns: undefined
                           },
"moderate_member":
{ Args: { "p_action": string,"p_room": string,"p_user": string }; Returns: undefined
                           },
"my_session_history":
{ Args: { "p_before"?: string,"p_limit"?: number }; Returns: {
              "completed_goal": boolean,"duration_seconds": number,"focused_seconds": number,"goal_status": string,"lock_broken": boolean,"objective": string,"phone_away_kept": boolean,"room_id": string,"room_name": string,"session_id": string,"starts_at": string
            }[]
                           },
"notify":
{ Args: { "p_actor": string,"p_payload"?: Json,"p_type": string,"p_user": string }; Returns: undefined
                           },
"pending_goal_claims":
{ Args: { "p_room"?: string }; Returns: {
              "approvals": number,"avatar_path": string,"closes_at": string,"display_name": string,"needed": number,"objective": string,"room_id": string,"room_name": string,"session_id": string,"user_id": string,"username": string
            }[]
                           },
"points_summary":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"recap_manifest":
{ Args: { "p_lockin": string }; Returns: Json
                           },
"record_invite_shared":
{ Args: { "p_room": string }; Returns: undefined
                           },
"refresh_challenge":
{ Args: { "p_challenge": string }; Returns: undefined
                           },
"register_clip":
{ Args: { "p_frames": number,"p_path": string,"p_session": string }; Returns: undefined
                           },
"register_study_day":
{ Args: { "p_at": string,"p_user": string }; Returns: undefined
                           },
"remove_friend":
{ Args: { "p_user": string }; Returns: undefined
                           },
"report_lock_broken":
{ Args: { "p_reason": string,"p_session": string }; Returns: undefined
                           },
"report_result":
{ Args: { "p_completed_goal": boolean,"p_phone_away_kept"?: boolean,"p_session": string }; Returns: {
              "clip_frames": number | null,
"clip_path": string | null,
"completed_goal": boolean | null,
"film_opt_in": boolean,
"finalized_at": string | null,
"focused_seconds": number,
"goal_resolved_at": string | null,
"goal_status": string | null,
"joined_at": string,
"left_at": string | null,
"lock_blocked_count": number | null,
"lock_broken_at": string | null,
"lock_broken_reason": string | null,
"lock_scope": string | null,
"objective": string,
"phone_away_at": string | null,
"phone_away_kept": boolean | null,
"phone_away_mode": Database["public"]['Enums']["phone_away_mode"] | null,
"reported_at": string | null,
"session_id": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "focus_participants"
        isOneToOne: true
        isSetofReturn: false
      } },
"require_auth":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"require_stake":
{ Args: { "p_challenge": string,"p_user": string }; Returns: undefined
                           },
"resolve_goal":
{ Args: { "p_session": string,"p_status": string,"p_user": string }; Returns: undefined
                           },
"resolve_stale_goal_claims":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"respond_challenge":
{ Args: { "p_accept": boolean,"p_challenge": string }; Returns: undefined
                           },
"respond_friend_request":
{ Args: { "p_accept": boolean,"p_friendship": string }; Returns: {
              "addressee_id": string,
"created_at": string,
"id": string,
"requester_id": string,
"responded_at": string | null,
"status": Database["public"]['Enums']["friendship_status"]
            }
                          SetofOptions: {
        from: "*"
        to: "friendships"
        isOneToOne: true
        isSetofReturn: false
      } },
"room_preview":
{ Args: { "p_code": string }; Returns: {
              "description": string,"id": string,"member_count": number,"name": string,"owner_name": string,"theme": string
            }[]
                           },
"room_role_of":
{ Args: { "p_room": string,"p_user"?: string }; Returns: Database["public"]['Enums']["room_role"]
                           },
"send_friend_request":
{ Args: { "p_user": string }; Returns: {
              "addressee_id": string,
"created_at": string,
"id": string,
"requester_id": string,
"responded_at": string | null,
"status": Database["public"]['Enums']["friendship_status"]
            }
                          SetofOptions: {
        from: "*"
        to: "friendships"
        isOneToOne: true
        isSetofReturn: false
      } },
"server_now":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"set_film_opt_in":
{ Args: { "p_on": boolean,"p_session": string }; Returns: undefined
                           },
"set_phone_away":
{ Args: { "p_blocked"?: number,"p_mode"?: Database["public"]['Enums']["phone_away_mode"],"p_on": boolean,"p_scope"?: string,"p_session": string }; Returns: undefined
                           },
"set_room_favourite":
{ Args: { "p_favourite": boolean,"p_room": string }; Returns: undefined
                           },
"set_session_objective":
{ Args: { "p_objective": string,"p_session": string }; Returns: undefined
                           },
"settle_challenge":
{ Args: { "p_challenge": string }; Returns: boolean
                           },
"settle_loss":
{ Args: { "p_challenge": string,"p_user": string }; Returns: undefined
                           },
"settle_win":
{ Args: { "p_challenge": string,"p_user": string }; Returns: undefined
                           },
"start_session":
{ Args: { "p_break_seconds"?: number,"p_duration_seconds": number,"p_objective"?: string,"p_room": string }; Returns: {
              "break_ends_at": string,
"break_seconds": number,
"completed_at": string | null,
"created_at": string,
"created_by": string,
"duration_seconds": number,
"ends_at": string,
"id": string,
"lockin_id": string,
"objective": string,
"room_id": string | null,
"sequence_no": number,
"starts_at": string,
"status": Database["public"]['Enums']["session_status"]
            }
                          SetofOptions: {
        from: "*"
        to: "focus_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"submit_challenge_proof":
{ Args: { "p_body"?: string,"p_challenge": string,"p_image_path"?: string }; Returns: {
              "body": string,
"challenge_id": string,
"created_at": string,
"decided_at": string | null,
"id": string,
"image_path": string | null,
"user_id": string,
"verdict": Database["public"]['Enums']["submission_verdict"]
            }
                          SetofOptions: {
        from: "*"
        to: "challenge_submissions"
        isOneToOne: true
        isSetofReturn: false
      } },
"track":
{ Args: { "p_name": string,"p_props"?: Json,"p_user": string }; Returns: undefined
                           },
"week_start":
{ Args: { "p_tz": string }; Returns: string
                           },
"weekly_progress":
{ Args: { "p_room"?: string }; Returns: Json
                           }
          }
          Enums: {
            "challenge_format": "individual"|"head_to_head"|"group"|"weekly"|"streak","challenge_metric": "manual"|"focus_minutes"|"sessions"|"streak_days"|"daily_minutes"|"count","challenge_status": "open"|"completed"|"expired"|"cancelled","friendship_status": "pending"|"accepted"|"declined","participant_status": "invited"|"accepted"|"declined"|"completed"|"failed","phone_away_mode": "honor"|"screen_time","room_role": "owner"|"moderator"|"member","room_visibility": "private"|"public","session_status": "active"|"break"|"completed"|"cancelled","submission_verdict": "pending"|"approved"|"rejected","verification_method": "self"|"written"|"image"|"vote"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "challenge_format": ["individual", "head_to_head", "group", "weekly", "streak"],"challenge_metric": ["manual", "focus_minutes", "sessions", "streak_days", "daily_minutes", "count"],"challenge_status": ["open", "completed", "expired", "cancelled"],"friendship_status": ["pending", "accepted", "declined"],"participant_status": ["invited", "accepted", "declined", "completed", "failed"],"phone_away_mode": ["honor", "screen_time"],"room_role": ["owner", "moderator", "member"],"room_visibility": ["private", "public"],"session_status": ["active", "break", "completed", "cancelled"],"submission_verdict": ["pending", "approved", "rejected"],"verification_method": ["self", "written", "image", "vote"]
          }
        }
} as const
