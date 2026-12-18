export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      board_images: {
        Row: {
          board_id: number
          image_id: number
          position: number
        }
        ComputedFields: never
        Insert: {
          board_id: number
          image_id: number
          position?: number
        }
        Update: {
          board_id?: number
          image_id?: number
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "board_images_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "board_images_image_id_fkey"
            columns: ["image_id"]
            isOneToOne: false
            referencedRelation: "images"
            referencedColumns: ["id"]
          },
        ]
      }
      boards: {
        Row: {
          cover_image_id: number | null
          created_at: string
          description: string
          id: number
          owner_id: string
          title: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          cover_image_id?: number | null
          created_at?: string
          description?: string
          id?: never
          owner_id: string
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          cover_image_id?: number | null
          created_at?: string
          description?: string
          id?: never
          owner_id?: string
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "boards_cover_image_id_fkey"
            columns: ["cover_image_id"]
            isOneToOne: false
            referencedRelation: "images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boards_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      direct_messages: {
        Row: {
          body: string
          created_at: string
          id: number
          read_at: string | null
          recipient_id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: never
          read_at?: string | null
          recipient_id: string
          sender_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: never
          read_at?: string | null
          recipient_id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "direct_messages_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "direct_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      friendships: {
        Row: {
          addressee_id: string
          created_at: string
          id: number
          requester_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          addressee_id: string
          created_at?: string
          id?: never
          requester_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          addressee_id?: string
          created_at?: string
          id?: never
          requester_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "friendships_addressee_id_fkey"
            columns: ["addressee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      images: {
        Row: {
          created_at: string
          id: number
          label: string
          owner_id: string
          storage_path: string
          tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          label: string
          owner_id: string
          storage_path: string
          tags?: string[]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: never
          label?: string
          owner_id?: string
          storage_path?: string
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "images_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      match_cards: {
        Row: {
          id: number
          image_id: number | null
          label_snapshot: string
          match_id: number
          position: number
          storage_path_snapshot: string
        }
        ComputedFields: never
        Insert: {
          id?: never
          image_id?: number | null
          label_snapshot: string
          match_id: number
          position: number
          storage_path_snapshot: string
        }
        Update: {
          id?: never
          image_id?: number | null
          label_snapshot?: string
          match_id?: number
          position?: number
          storage_path_snapshot?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_cards_image_id_fkey"
            columns: ["image_id"]
            isOneToOne: false
            referencedRelation: "images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_cards_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_events: {
        Row: {
          actor_id: string | null
          created_at: string
          event_type: string
          id: number
          match_id: number
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_type: string
          id?: never
          match_id: number
          payload?: NonNullable<Json>
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_type?: string
          id?: never
          match_id?: number
          payload?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "match_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_events_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_invites: {
        Row: {
          created_at: string
          id: number
          invitee_id: string
          inviter_id: string
          match_id: number
          room_code: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          invitee_id: string
          inviter_id: string
          match_id: number
          room_code: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: never
          invitee_id?: string
          inviter_id?: string
          match_id?: number
          room_code?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_invites_invitee_id_fkey"
            columns: ["invitee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_invites_inviter_id_fkey"
            columns: ["inviter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_invites_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_player_state: {
        Row: {
          flipped_card_ids: number[]
          match_id: number
          remaining_count: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          flipped_card_ids?: number[]
          match_id: number
          remaining_count?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          flipped_card_ids?: number[]
          match_id?: number
          remaining_count?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_player_state_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_player_state_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      match_secrets: {
        Row: {
          found_secret_card_ids: number[]
          match_id: number
          picked_at: string
          second_secret_match_card_id: number | null
          secret_match_card_id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          found_secret_card_ids?: number[]
          match_id: number
          picked_at?: string
          second_secret_match_card_id?: number | null
          secret_match_card_id: number
          user_id: string
        }
        Update: {
          found_secret_card_ids?: number[]
          match_id?: number
          picked_at?: string
          second_secret_match_card_id?: number | null
          secret_match_card_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_secrets_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_secrets_second_secret_match_card_id_fkey"
            columns: ["second_secret_match_card_id"]
            isOneToOne: false
            referencedRelation: "match_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_secrets_secret_match_card_id_fkey"
            columns: ["secret_match_card_id"]
            isOneToOne: false
            referencedRelation: "match_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_secrets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          allow_free_text_answers: boolean
          board_title_snapshot: string | null
          card_count: number
          created_at: string
          current_turn_user_id: string | null
          double_secret_guess_mode: string
          finished_at: string | null
          game_mode: string
          guest_id: string | null
          guest_remaining_count: number
          hide_card_names: boolean
          host_id: string
          host_remaining_count: number
          id: number
          question_limit: number | null
          rematch_match_id: number | null
          room_code: string
          secret_count: number
          secret_selection: string
          series_best_of: number | null
          series_id: string
          source_board_id: number | null
          started_at: string | null
          status: string
          turn_phase: string
          turn_started_at: string | null
          turn_timer_action: string
          turn_timer_seconds: number | null
          updated_at: string
          win_reason: string | null
          winner_id: string | null
          wrong_guess_rule: string
        }
        ComputedFields: never
        Insert: {
          allow_free_text_answers?: boolean
          board_title_snapshot?: string | null
          card_count?: number
          created_at?: string
          current_turn_user_id?: string | null
          double_secret_guess_mode?: string
          finished_at?: string | null
          game_mode?: string
          guest_id?: string | null
          guest_remaining_count?: number
          hide_card_names?: boolean
          host_id: string
          host_remaining_count?: number
          id?: never
          question_limit?: number | null
          rematch_match_id?: number | null
          room_code: string
          secret_count?: number
          secret_selection?: string
          series_best_of?: number | null
          series_id?: string
          source_board_id?: number | null
          started_at?: string | null
          status?: string
          turn_phase?: string
          turn_started_at?: string | null
          turn_timer_action?: string
          turn_timer_seconds?: number | null
          updated_at?: string
          win_reason?: string | null
          winner_id?: string | null
          wrong_guess_rule?: string
        }
        Update: {
          allow_free_text_answers?: boolean
          board_title_snapshot?: string | null
          card_count?: number
          created_at?: string
          current_turn_user_id?: string | null
          double_secret_guess_mode?: string
          finished_at?: string | null
          game_mode?: string
          guest_id?: string | null
          guest_remaining_count?: number
          hide_card_names?: boolean
          host_id?: string
          host_remaining_count?: number
          id?: never
          question_limit?: number | null
          rematch_match_id?: number | null
          room_code?: string
          secret_count?: number
          secret_selection?: string
          series_best_of?: number | null
          series_id?: string
          source_board_id?: number | null
          started_at?: string | null
          status?: string
          turn_phase?: string
          turn_started_at?: string | null
          turn_timer_action?: string
          turn_timer_seconds?: number | null
          updated_at?: string
          win_reason?: string | null
          winner_id?: string | null
          wrong_guess_rule?: string
        }
        Relationships: [
          {
            foreignKeyName: "matches_current_turn_user_id_fkey"
            columns: ["current_turn_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_rematch_match_id_fkey"
            columns: ["rematch_match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_source_board_id_fkey"
            columns: ["source_board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_winner_id_fkey"
            columns: ["winner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          board_color: string | null
          created_at: string
          display_name: string | null
          id: string
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          board_color?: string | null
          created_at?: string
          display_name?: string | null
          id: string
          updated_at?: string
          username?: string | null
        }
        Update: {
          avatar_path?: string | null
          board_color?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      answer_question: {
        Args: { p_answer: string; p_match_id: number }
        Returns: {
          allow_free_text_answers: boolean
          board_title_snapshot: string | null
          card_count: number
          created_at: string
          current_turn_user_id: string | null
          double_secret_guess_mode: string
          finished_at: string | null
          game_mode: string
          guest_id: string | null
          guest_remaining_count: number
          hide_card_names: boolean
          host_id: string
          host_remaining_count: number
          id: number
          question_limit: number | null
          rematch_match_id: number | null
          room_code: string
          secret_count: number
          secret_selection: string
          series_best_of: number | null
          series_id: string
          source_board_id: number | null
          started_at: string | null
          status: string
          turn_phase: string
          turn_started_at: string | null
          turn_timer_action: string
          turn_timer_seconds: number | null
          updated_at: string
          win_reason: string | null
          winner_id: string | null
          wrong_guess_rule: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      ask_question: {
        Args: { p_match_id: number; p_question: string }
        Returns: {
          allow_free_text_answers: boolean
          board_title_snapshot: string | null
          card_count: number
          created_at: string
          current_turn_user_id: string | null
          double_secret_guess_mode: string
          finished_at: string | null
          game_mode: string
          guest_id: string | null
          guest_remaining_count: number
          hide_card_names: boolean
          host_id: string
          host_remaining_count: number
          id: number
          question_limit: number | null
          rematch_match_id: number | null
          room_code: string
          secret_count: number
          secret_selection: string
          series_best_of: number | null
          series_id: string
          source_board_id: number | null
          started_at: string | null
          status: string
          turn_phase: string
          turn_started_at: string | null
          turn_timer_action: string
          turn_timer_seconds: number | null
          updated_at: string
          win_reason: string | null
          winner_id: string | null
          wrong_guess_rule: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      can_delete_image_storage: {
        Args: { p_storage_path: string }
        Returns: boolean
      }
      create_rematch: {
        Args: { p_match_id: number }
        Returns: {
          allow_free_text_answers: boolean
          board_title_snapshot: string | null
          card_count: number
          created_at: string
          current_turn_user_id: string | null
          double_secret_guess_mode: string
          finished_at: string | null
          game_mode: string
          guest_id: string | null
          guest_remaining_count: number
          hide_card_names: boolean
          host_id: string
          host_remaining_count: number
          id: number
          question_limit: number | null
          rematch_match_id: number | null
          room_code: string
          secret_count: number
          secret_selection: string
          series_best_of: number | null
          series_id: string
          source_board_id: number | null
          started_at: string | null
          status: string
          turn_phase: string
          turn_started_at: string | null
          turn_timer_action: string
          turn_timer_seconds: number | null
          updated_at: string
          win_reason: string | null
          winner_id: string | null
          wrong_guess_rule: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      end_turn: {
        Args: { p_match_id: number }
        Returns: {
          allow_free_text_answers: boolean
          board_title_snapshot: string | null
          card_count: number
          created_at: string
          current_turn_user_id: string | null
          double_secret_guess_mode: string
          finished_at: string | null
          game_mode: string
          guest_id: string | null
          guest_remaining_count: number
          hide_card_names: boolean
          host_id: string
          host_remaining_count: number
          id: number
          question_limit: number | null
          rematch_match_id: number | null
          room_code: string
          secret_count: number
          secret_selection: string
          series_best_of: number | null
          series_id: string
          source_board_id: number | null
          started_at: string | null
          status: string
          turn_phase: string
          turn_started_at: string | null
          turn_timer_action: string
          turn_timer_seconds: number | null
          updated_at: string
          win_reason: string | null
          winner_id: string | null
          wrong_guess_rule: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      enforce_turn_timeout: {
        Args: { p_match_id: number }
        Returns: {
          allow_free_text_answers: boolean
          board_title_snapshot: string | null
          card_count: number
          created_at: string
          current_turn_user_id: string | null
          double_secret_guess_mode: string
          finished_at: string | null
          game_mode: string
          guest_id: string | null
          guest_remaining_count: number
          hide_card_names: boolean
          host_id: string
          host_remaining_count: number
          id: number
          question_limit: number | null
          rematch_match_id: number | null
          room_code: string
          secret_count: number
          secret_selection: string
          series_best_of: number | null
          series_id: string
          source_board_id: number | null
          started_at: string | null
          status: string
          turn_phase: string
          turn_started_at: string | null
          turn_timer_action: string
          turn_timer_seconds: number | null
          updated_at: string
          win_reason: string | null
          winner_id: string | null
          wrong_guess_rule: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      forfeit_match: {
        Args: { p_match_id: number }
        Returns: {
          allow_free_text_answers: boolean
          board_title_snapshot: string | null
          card_count: number
          created_at: string
          current_turn_user_id: string | null
          double_secret_guess_mode: string
          finished_at: string | null
          game_mode: string
          guest_id: string | null
          guest_remaining_count: number
          hide_card_names: boolean
          host_id: string
          host_remaining_count: number
          id: number
          question_limit: number | null
          rematch_match_id: number | null
          room_code: string
          secret_count: number
          secret_selection: string
          series_best_of: number | null
          series_id: string
          source_board_id: number | null
          started_at: string | null
          status: string
          turn_phase: string
          turn_started_at: string | null
          turn_timer_action: string
          turn_timer_seconds: number | null
          updated_at: string
          win_reason: string | null
          winner_id: string | null
          wrong_guess_rule: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      generate_room_code: { Args: Record<PropertyKey, never>; Returns: string }
      health_check: { Args: Record<PropertyKey, never>; Returns: Json }
      invite_friend_to_match: {
        Args: { p_invitee_id: string; p_match_id: number }
        Returns: {
          created_at: string
          id: number
          invitee_id: string
          inviter_id: string
          match_id: number
          room_code: string
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "match_invites"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      join_match_by_code: {
        Args: { p_room_code: string }
        Returns: {
          allow_free_text_answers: boolean
          board_title_snapshot: string | null
          card_count: number
          created_at: string
          current_turn_user_id: string | null
          double_secret_guess_mode: string
          finished_at: string | null
          game_mode: string
          guest_id: string | null
          guest_remaining_count: number
          hide_card_names: boolean
          host_id: string
          host_remaining_count: number
          id: number
          question_limit: number | null
          rematch_match_id: number | null
          room_code: string
          secret_count: number
          secret_selection: string
          series_best_of: number | null
          series_id: string
          source_board_id: number | null
          started_at: string | null
          status: string
          turn_phase: string
          turn_started_at: string | null
          turn_timer_action: string
          turn_timer_seconds: number | null
          updated_at: string
          win_reason: string | null
          winner_id: string | null
          wrong_guess_rule: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      leave_match_lobby: { Args: { p_match_id: number }; Returns: undefined }
      pick_secret_card: {
        Args: {
          p_match_card_id: number
          p_match_id: number
          p_second_match_card_id?: number
        }
        Returns: {
          allow_free_text_answers: boolean
          board_title_snapshot: string | null
          card_count: number
          created_at: string
          current_turn_user_id: string | null
          double_secret_guess_mode: string
          finished_at: string | null
          game_mode: string
          guest_id: string | null
          guest_remaining_count: number
          hide_card_names: boolean
          host_id: string
          host_remaining_count: number
          id: number
          question_limit: number | null
          rematch_match_id: number | null
          room_code: string
          secret_count: number
          secret_selection: string
          series_best_of: number | null
          series_id: string
          source_board_id: number | null
          started_at: string | null
          status: string
          turn_phase: string
          turn_started_at: string | null
          turn_timer_action: string
          turn_timer_seconds: number | null
          updated_at: string
          win_reason: string | null
          winner_id: string | null
          wrong_guess_rule: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_match_free_text_answers: {
        Args: { p_allow: boolean; p_match_id: number }
        Returns: {
          allow_free_text_answers: boolean
          board_title_snapshot: string | null
          card_count: number
          created_at: string
          current_turn_user_id: string | null
          double_secret_guess_mode: string
          finished_at: string | null
          game_mode: string
          guest_id: string | null
          guest_remaining_count: number
          hide_card_names: boolean
          host_id: string
          host_remaining_count: number
          id: number
          question_limit: number | null
          rematch_match_id: number | null
          room_code: string
          secret_count: number
          secret_selection: string
          series_best_of: number | null
          series_id: string
          source_board_id: number | null
          started_at: string | null
          status: string
          turn_phase: string
          turn_started_at: string | null
          turn_timer_action: string
          turn_timer_seconds: number | null
          updated_at: string
          win_reason: string | null
          winner_id: string | null
          wrong_guess_rule: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      start_match: {
        Args: { p_match_id: number }
        Returns: {
          allow_free_text_answers: boolean
          board_title_snapshot: string | null
          card_count: number
          created_at: string
          current_turn_user_id: string | null
          double_secret_guess_mode: string
          finished_at: string | null
          game_mode: string
          guest_id: string | null
          guest_remaining_count: number
          hide_card_names: boolean
          host_id: string
          host_remaining_count: number
          id: number
          question_limit: number | null
          rematch_match_id: number | null
          room_code: string
          secret_count: number
          secret_selection: string
          series_best_of: number | null
          series_id: string
          source_board_id: number | null
          started_at: string | null
          status: string
          turn_phase: string
          turn_started_at: string | null
          turn_timer_action: string
          turn_timer_seconds: number | null
          updated_at: string
          win_reason: string | null
          winner_id: string | null
          wrong_guess_rule: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      submit_guess: {
        Args: {
          p_guessed_match_card_id: number
          p_match_id: number
          p_second_guessed_match_card_id?: number
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
