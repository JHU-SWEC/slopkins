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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      activity_seen: {
        Row: {
          favorites_seen_at: string | null
          seen_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          favorites_seen_at?: string | null
          seen_at?: string | null
          user_id: string
        }
        Update: {
          favorites_seen_at?: string | null
          seen_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_seen_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      blocked_terms: {
        Row: {
          created_at: string
          match: string
          term: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          match?: string
          term: string
        }
        Update: {
          created_at?: string
          match?: string
          term?: string
        }
        Relationships: []
      }
      comment_likes: {
        Row: {
          comment_id: number
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id: number
          created_at?: string
          user_id: string
        }
        Update: {
          comment_id?: number
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comment_likes_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "meal_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comment_likes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comment_mentions: {
        Row: {
          comment_id: number
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id: number
          created_at?: string
          user_id: string
        }
        Update: {
          comment_id?: number
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comment_mentions_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "meal_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comment_mentions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comparisons: {
        Row: {
          created_at: string
          id: number
          loser_dish_id: number
          user_id: string
          winner_dish_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          loser_dish_id: number
          user_id: string
          winner_dish_id: number
        }
        Update: {
          created_at?: string
          id?: never
          loser_dish_id?: number
          user_id?: string
          winner_dish_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "comparisons_loser_dish_id_fkey"
            columns: ["loser_dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comparisons_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comparisons_winner_dish_id_fkey"
            columns: ["winner_dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
        ]
      }
      content_reports: {
        Row: {
          comment_id: number | null
          created_at: string
          details: string | null
          id: number
          meal_id: number | null
          profile_id: string | null
          reason: string
          reported_body: string | null
          reported_kind: string
          reported_user_id: string
          reported_username: string | null
          reporter_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          comment_id?: number | null
          created_at?: string
          details?: string | null
          id?: never
          meal_id?: number | null
          profile_id?: string | null
          reason: string
          reported_body?: string | null
          reported_kind: string
          reported_user_id: string
          reported_username?: string | null
          reporter_id?: string | null
          status?: string
        }
        Update: {
          comment_id?: number | null
          created_at?: string
          details?: string | null
          id?: never
          meal_id?: number | null
          profile_id?: string | null
          reason?: string
          reported_body?: string | null
          reported_kind?: string
          reported_user_id?: string
          reported_username?: string | null
          reporter_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_reports_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "meal_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_reports_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_reports_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dining_halls: {
        Row: {
          id: number
          name: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          id?: never
          name: string
          slug: string
        }
        Update: {
          id?: never
          name?: string
          slug?: string
        }
        Relationships: []
      }
      dish_alerts: {
        Row: {
          created_at: string
          dish_id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dish_id: number
          user_id: string
        }
        Update: {
          created_at?: string
          dish_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dish_alerts_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dish_alerts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dish_embedding_vectors: {
        Row: {
          created_at: string
          embedding: string
          scale: number
          vector_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          embedding: string
          scale: number
          vector_key: string
        }
        Update: {
          created_at?: string
          embedding?: string
          scale?: number
          vector_key?: string
        }
        Relationships: []
      }
      dish_embeddings: {
        Row: {
          embedding: string
          model: string
          name: string
          nutrislice_food_id: number
          prompt_version: number
          scale: number
          updated_at: string
          vector_key: string | null
        }
        ComputedFields: never
        Insert: {
          embedding: string
          model: string
          name: string
          nutrislice_food_id: number
          prompt_version: number
          scale: number
          updated_at?: string
          vector_key?: string | null
        }
        Update: {
          embedding?: string
          model?: string
          name?: string
          nutrislice_food_id?: number
          prompt_version?: number
          scale?: number
          updated_at?: string
          vector_key?: string | null
        }
        Relationships: []
      }
      dish_favorites: {
        Row: {
          created_at: string
          dish_id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dish_id: number
          user_id: string
        }
        Update: {
          created_at?: string
          dish_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dish_favorites_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dish_favorites_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dishes: {
        Row: {
          calories: number | null
          carbs_g: number | null
          created_at: string
          dietary_tags: string[]
          fat_g: number | null
          id: number
          ingredients: string | null
          name: string
          nutrislice_food_id: number
          nutrition: Json | null
          protein_g: number | null
          rankable: boolean
          serving_grams: number | null
          serving_size: string | null
        }
        ComputedFields: never
        Insert: {
          calories?: number | null
          carbs_g?: number | null
          created_at?: string
          dietary_tags?: string[]
          fat_g?: number | null
          id?: never
          ingredients?: string | null
          name: string
          nutrislice_food_id: number
          nutrition?: Json | null
          protein_g?: number | null
          rankable?: boolean
          serving_grams?: number | null
          serving_size?: string | null
        }
        Update: {
          calories?: number | null
          carbs_g?: number | null
          created_at?: string
          dietary_tags?: string[]
          fat_g?: number | null
          id?: never
          ingredients?: string | null
          name?: string
          nutrislice_food_id?: number
          nutrition?: Json | null
          protein_g?: number | null
          rankable?: boolean
          serving_grams?: number | null
          serving_size?: string | null
        }
        Relationships: []
      }
      feedback: {
        Row: {
          body: string
          created_at: string
          id: number
          page: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: never
          page?: string | null
          user_id?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          id?: never
          page?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      follows: {
        Row: {
          created_at: string
          followee_id: string
          follower_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          followee_id: string
          follower_id: string
        }
        Update: {
          created_at?: string
          followee_id?: string
          follower_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "follows_followee_id_fkey"
            columns: ["followee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_comments: {
        Row: {
          body: string
          created_at: string
          deleted_at: string | null
          id: number
          meal_id: number
          parent_id: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          deleted_at?: string | null
          id?: never
          meal_id: number
          parent_id?: number | null
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          id?: never
          meal_id?: number
          parent_id?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_comments_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "meal_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_comments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_dishes: {
        Row: {
          dish_id: number
          meal_id: number
          rank_status: Database["public"]["Enums"]["rank_status"]
        }
        ComputedFields: never
        Insert: {
          dish_id: number
          meal_id: number
          rank_status?: Database["public"]["Enums"]["rank_status"]
        }
        Update: {
          dish_id?: number
          meal_id?: number
          rank_status?: Database["public"]["Enums"]["rank_status"]
        }
        Relationships: [
          {
            foreignKeyName: "meal_dishes_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_dishes_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_likes: {
        Row: {
          created_at: string
          meal_id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          meal_id: number
          user_id: string
        }
        Update: {
          created_at?: string
          meal_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_likes_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_likes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_tags: {
        Row: {
          created_at: string
          meal_id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          meal_id: number
          user_id: string
        }
        Update: {
          created_at?: string
          meal_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_tags_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_tags_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meals: {
        Row: {
          caption: string | null
          client_id: string | null
          created_at: string
          custom_title: string | null
          deleted_at: string | null
          dining_hall_id: number | null
          eaten_on: string
          id: number
          kind: string
          meal: Database["public"]["Enums"]["meal_type"] | null
          photo_deleted_at: string | null
          photo_path: string | null
          plate_title_sources: Json | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          client_id?: string | null
          created_at?: string
          custom_title?: string | null
          deleted_at?: string | null
          dining_hall_id?: number | null
          eaten_on?: string
          id?: never
          kind?: string
          meal?: Database["public"]["Enums"]["meal_type"] | null
          photo_deleted_at?: string | null
          photo_path?: string | null
          plate_title_sources?: Json | null
          user_id: string
        }
        Update: {
          caption?: string | null
          client_id?: string | null
          created_at?: string
          custom_title?: string | null
          deleted_at?: string | null
          dining_hall_id?: number | null
          eaten_on?: string
          id?: never
          kind?: string
          meal?: Database["public"]["Enums"]["meal_type"] | null
          photo_deleted_at?: string | null
          photo_path?: string | null
          plate_title_sources?: Json | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meals_dining_hall_id_fkey"
            columns: ["dining_hall_id"]
            isOneToOne: false
            referencedRelation: "dining_halls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_fetches: {
        Row: {
          fetched_at: string
          nutrislice_menu_id: number
          served_on: string
        }
        ComputedFields: never
        Insert: {
          fetched_at?: string
          nutrislice_menu_id: number
          served_on: string
        }
        Update: {
          fetched_at?: string
          nutrislice_menu_id?: number
          served_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_fetches_nutrislice_menu_id_fkey"
            columns: ["nutrislice_menu_id"]
            isOneToOne: false
            referencedRelation: "nutrislice_menus"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          dish_id: number
          id: number
          nutrislice_menu_id: number
          position: number | null
          served_on: string
          station: string | null
        }
        ComputedFields: never
        Insert: {
          dish_id: number
          id?: never
          nutrislice_menu_id: number
          position?: number | null
          served_on: string
          station?: string | null
        }
        Update: {
          dish_id?: number
          id?: never
          nutrislice_menu_id?: number
          position?: number | null
          served_on?: string
          station?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_nutrislice_menu_id_fkey"
            columns: ["nutrislice_menu_id"]
            isOneToOne: false
            referencedRelation: "nutrislice_menus"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_snapshots: {
        Row: {
          fetched_at: string
          hall_slug: string
          payload_version: number
          service_date: string
          source_week: string
          tabs: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          fetched_at: string
          hall_slug: string
          payload_version: number
          service_date: string
          source_week: string
          tabs: NonNullable<Json>
        }
        Update: {
          fetched_at?: string
          hall_slug?: string
          payload_version?: number
          service_date?: string
          source_week?: string
          tabs?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "menu_snapshots_hall_slug_fkey"
            columns: ["hall_slug"]
            isOneToOne: false
            referencedRelation: "dining_halls"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "menu_snapshots_hall_slug_fkey"
            columns: ["hall_slug"]
            isOneToOne: false
            referencedRelation: "dish_places"
            referencedColumns: ["hall_slug"]
          },
        ]
      }
      notification_outbox: {
        Row: {
          actor_id: string
          claimed_at: string | null
          comment_id: number | null
          created_at: string
          id: number
          kind: string
          meal_id: number | null
          sent_at: string | null
          tickets: Json | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          claimed_at?: string | null
          comment_id?: number | null
          created_at?: string
          id?: never
          kind: string
          meal_id?: number | null
          sent_at?: string | null
          tickets?: Json | null
          user_id: string
        }
        Update: {
          actor_id?: string
          claimed_at?: string | null
          comment_id?: number | null
          created_at?: string
          id?: never
          kind?: string
          meal_id?: number | null
          sent_at?: string | null
          tickets?: Json | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_outbox_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_outbox_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "meal_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_outbox_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_outbox_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      nutrislice_menus: {
        Row: {
          dining_hall_id: number
          id: number
          label: string
          meal: Database["public"]["Enums"]["meal_type"] | null
          menu_type_slug: string
          school_slug: string
        }
        ComputedFields: never
        Insert: {
          dining_hall_id: number
          id?: never
          label: string
          meal?: Database["public"]["Enums"]["meal_type"] | null
          menu_type_slug: string
          school_slug: string
        }
        Update: {
          dining_hall_id?: number
          id?: never
          label?: string
          meal?: Database["public"]["Enums"]["meal_type"] | null
          menu_type_slug?: string
          school_slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "nutrislice_menus_dining_hall_id_fkey"
            columns: ["dining_hall_id"]
            isOneToOne: false
            referencedRelation: "dining_halls"
            referencedColumns: ["id"]
          },
        ]
      }
      plate_presets: {
        Row: {
          created_at: string
          dining_hall_id: number | null
          id: number
          items: Json
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dining_hall_id?: number | null
          id?: never
          items: Json
          name: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          dining_hall_id?: number | null
          id?: never
          items?: Json
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plate_presets_dining_hall_id_fkey"
            columns: ["dining_hall_id"]
            isOneToOne: false
            referencedRelation: "dining_halls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plate_presets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      plate_rankings: {
        Row: {
          comment: string | null
          created_at: string
          meal_id: number
          score: number
          sentiment: Database["public"]["Enums"]["sentiment"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          meal_id: number
          score: number
          sentiment: Database["public"]["Enums"]["sentiment"]
          updated_at?: string
          user_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          meal_id?: number
          score?: number
          sentiment?: Database["public"]["Enums"]["sentiment"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plate_rankings_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: true
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plate_rankings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      plate_scan_events: {
        Row: {
          action: string
          item: NonNullable<Json>
          scan_uuid: string
          sequence: number
        }
        ComputedFields: never
        Insert: {
          action: string
          item: NonNullable<Json>
          scan_uuid: string
          sequence: number
        }
        Update: {
          action?: string
          item?: NonNullable<Json>
          scan_uuid?: string
          sequence?: number
        }
        Relationships: [
          {
            foreignKeyName: "plate_scan_events_scan_uuid_fkey"
            columns: ["scan_uuid"]
            isOneToOne: false
            referencedRelation: "plate_scans"
            referencedColumns: ["scan_uuid"]
          },
        ]
      }
      plate_scan_meals: {
        Row: {
          meal_id: number
          scan_uuid: string
          selections: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          meal_id: number
          scan_uuid: string
          selections: NonNullable<Json>
        }
        Update: {
          meal_id?: number
          scan_uuid?: string
          selections?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "plate_scan_meals_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: true
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plate_scan_meals_scan_uuid_fkey"
            columns: ["scan_uuid"]
            isOneToOne: true
            referencedRelation: "plate_scans"
            referencedColumns: ["scan_uuid"]
          },
        ]
      }
      plate_scan_models: {
        Row: {
          base_model: string
          examples: number
          id: number
          metrics: NonNullable<Json>
          promoted_at: string | null
          prompt_version: number
          trained_at: string
          weights_path: string | null
        }
        ComputedFields: never
        Insert: {
          base_model: string
          examples: number
          id?: never
          metrics: NonNullable<Json>
          promoted_at?: string | null
          prompt_version: number
          trained_at?: string
          weights_path?: string | null
        }
        Update: {
          base_model?: string
          examples?: number
          id?: never
          metrics?: NonNullable<Json>
          promoted_at?: string | null
          prompt_version?: number
          trained_at?: string
          weights_path?: string | null
        }
        Relationships: []
      }
      plate_scan_vectors: {
        Row: {
          representation: NonNullable<Json>
          scan_uuid: string
        }
        ComputedFields: never
        Insert: {
          representation: NonNullable<Json>
          scan_uuid: string
        }
        Update: {
          representation?: NonNullable<Json>
          scan_uuid?: string
        }
        Relationships: [
          {
            foreignKeyName: "plate_scan_vectors_scan_uuid_fkey"
            columns: ["scan_uuid"]
            isOneToOne: true
            referencedRelation: "plate_scans"
            referencedColumns: ["scan_uuid"]
          },
        ]
      }
      plate_scans: {
        Row: {
          chips: NonNullable<Json>
          created_at: string
          dining_hall_slug: string
          id: number
          meal: Database["public"]["Enums"]["meal_type"] | null
          menu_type_slug: string | null
          model: string
          prompt_version: number
          scan_uuid: string | null
          served_on: string
          station_results: Json | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chips: NonNullable<Json>
          created_at?: string
          dining_hall_slug: string
          id?: never
          meal?: Database["public"]["Enums"]["meal_type"] | null
          menu_type_slug?: string | null
          model: string
          prompt_version: number
          scan_uuid?: string | null
          served_on?: string
          station_results?: Json | null
          user_id?: string
        }
        Update: {
          chips?: NonNullable<Json>
          created_at?: string
          dining_hall_slug?: string
          id?: never
          meal?: Database["public"]["Enums"]["meal_type"] | null
          menu_type_slug?: string | null
          model?: string
          prompt_version?: number
          scan_uuid?: string | null
          served_on?: string
          station_results?: Json | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plate_scans_dining_hall_slug_fkey"
            columns: ["dining_hall_slug"]
            isOneToOne: false
            referencedRelation: "dining_halls"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "plate_scans_dining_hall_slug_fkey"
            columns: ["dining_hall_slug"]
            isOneToOne: false
            referencedRelation: "dish_places"
            referencedColumns: ["hall_slug"]
          },
          {
            foreignKeyName: "plate_scans_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          created_at: string
          display_name: string | null
          featured_badges: string[] | null
          grade: string | null
          id: string
          invite_emails_sent_count: number
          is_developer: boolean
          major: string | null
          profile_skin_enabled: boolean
          profile_skin_seen: boolean
          referral_code: string
          referral_count: number
          username: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          display_name?: string | null
          featured_badges?: string[] | null
          grade?: string | null
          id: string
          invite_emails_sent_count?: number
          is_developer?: boolean
          major?: string | null
          profile_skin_enabled?: boolean
          profile_skin_seen?: boolean
          referral_code?: string
          referral_count?: number
          username: string
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          display_name?: string | null
          featured_badges?: string[] | null
          grade?: string | null
          id?: string
          invite_emails_sent_count?: number
          is_developer?: boolean
          major?: string | null
          profile_skin_enabled?: boolean
          profile_skin_seen?: boolean
          referral_code?: string
          referral_count?: number
          username?: string
        }
        Relationships: []
      }
      push_settings: {
        Row: {
          comments: boolean
          follows: boolean
          likes: boolean
          tags: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comments?: boolean
          follows?: boolean
          likes?: boolean
          tags?: boolean
          user_id: string
        }
        Update: {
          comments?: boolean
          follows?: boolean
          likes?: boolean
          tags?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      push_tokens: {
        Row: {
          last_seen_at: string
          token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_seen_at?: string
          token: string
          user_id: string
        }
        Update: {
          last_seen_at?: string
          token?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      raw_meat_reports: {
        Row: {
          created_at: string
          dining_hall_id: number
          dish_name: string
          food_id: number
          id: number
          menu_type_slug: string
          served_on: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dining_hall_id: number
          dish_name: string
          food_id: number
          id?: never
          menu_type_slug: string
          served_on: string
          user_id: string
        }
        Update: {
          created_at?: string
          dining_hall_id?: number
          dish_name?: string
          food_id?: number
          id?: never
          menu_type_slug?: string
          served_on?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "raw_meat_reports_dining_hall_id_fkey"
            columns: ["dining_hall_id"]
            isOneToOne: false
            referencedRelation: "dining_halls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "raw_meat_reports_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rankings: {
        Row: {
          comment: string | null
          created_at: string
          dish_id: number
          score: number
          sentiment: Database["public"]["Enums"]["sentiment"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          dish_id: number
          score: number
          sentiment: Database["public"]["Enums"]["sentiment"]
          updated_at?: string
          user_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          dish_id?: number
          score?: number
          sentiment?: Database["public"]["Enums"]["sentiment"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rankings_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rankings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_plates: {
        Row: {
          created_at: string
          dining_hall_id: number
          dish_ids: number[]
          id: number
          meal: Database["public"]["Enums"]["meal_type"] | null
          meal_id: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dining_hall_id: number
          dish_ids: number[]
          id?: never
          meal?: Database["public"]["Enums"]["meal_type"] | null
          meal_id?: number | null
          user_id: string
        }
        Update: {
          created_at?: string
          dining_hall_id?: number
          dish_ids?: number[]
          id?: never
          meal?: Database["public"]["Enums"]["meal_type"] | null
          meal_id?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_plates_dining_hall_id_fkey"
            columns: ["dining_hall_id"]
            isOneToOne: false
            referencedRelation: "dining_halls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_plates_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_plates_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_dining_halls: {
        Row: {
          created_at: string
          dining_hall_id: number
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dining_hall_id: number
          status: string
          user_id: string
        }
        Update: {
          created_at?: string
          dining_hall_id?: number
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_dining_halls_dining_hall_id_fkey"
            columns: ["dining_hall_id"]
            isOneToOne: false
            referencedRelation: "dining_halls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_dining_halls_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      dish_places: {
        Row: {
          dish_id: number | null
          hall_slug: string | null
          served_on: string | null
          station: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "menu_items_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
        ]
      }
      dish_scores: {
        Row: {
          avg_score: number | null
          dish_id: number | null
          num_rankings: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "meal_dishes_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      account_files: {
        Args: { p_limit?: number; p_user: string }
        Returns: {
          bucket_id: string
          name: string
        }[]
      }
      block_user: { Args: { p_user: string }; Returns: undefined }
      claim_notification: { Args: { p_id: number }; Returns: Json }
      create_text_post: {
        Args: { p_body: string; p_photo_path?: string }
        Returns: number
      }
      dish_name_key: { Args: { p_name: string }; Returns: string }
      dish_scores_by_name: {
        Args: { p_food_ids: number[] }
        Returns: {
          avg_score: number
          num_rankings: number
          nutrislice_food_id: number
        }[]
      }
      log_and_rank_meal: {
        Args: {
          p_above?: number
          p_below?: number
          p_caption?: string
          p_client_id?: string
          p_custom_title?: string
          p_dining_hall_id: number
          p_dish_ids: number[]
          p_eaten_on?: string
          p_meal: Database["public"]["Enums"]["meal_type"]
          p_photo_path?: string
          p_sentiment: Database["public"]["Enums"]["sentiment"]
          p_tagged?: string[]
        }
        Returns: number
      }
      my_meal_by_client_id: {
        Args: { p_client_id: string }
        Returns: {
          deleted: boolean
          meal_id: number
        }[]
      }
      photos_to_purge: {
        Args: { p_limit?: number }
        Returns: {
          bucket_id: string
          name: string
        }[]
      }
      record_friend_invite_email_sent: {
        Args: { p_reservation: string }
        Returns: boolean
      }
      register_push_token: { Args: { p_token: string }; Returns: undefined }
      report_content: {
        Args: {
          p_comment_id?: number
          p_details?: string
          p_meal_id?: number
          p_profile_id?: string
          p_reason: string
        }
        Returns: {
          is_new: boolean
          report_id: number
        }[]
      }
      reserve_friend_invite_email: {
        Args: {
          p_sender: string
          p_recipient_hash: string
          p_sender_limit: number
          p_recipient_limit: number
        }
        Returns: string | null
      }
      complete_profile_onboarding: {
        Args: { p_display_name: string; p_referral_code?: string | null; p_username: string }
        Returns: boolean
      }
      acknowledge_activity_page: {
        Args: { p_expected: string; p_favorites?: string; p_social?: string }
        Returns: Json
      }
      add_comment: {
        Args: { p_body: string; p_meal_id: number; p_parent_id?: number }
        Returns: number
      }
      add_plate_scan_event: {
        Args: {
          p_action: string
          p_item: Json
          p_scan: string
          p_sequence: number
        }
        Returns: undefined
      }
      cache_menu_days: {
        Args: { p_days: Json; p_nutrislice_menu_id: number }
        Returns: undefined
      }
      count_activity_events: {
        Args: { p_as_of: string; p_seen?: string }
        Returns: number
      }
      count_profile_plates: { Args: { p_profile: string }; Returns: number }
      get_activity_page: {
        Args: {
          p_as_of: string
          p_before_at?: string
          p_before_key?: string
          p_before_kind?: string
          p_legacy?: boolean
        }
        Returns: Json
      }
      get_activity_state: { Args: Record<PropertyKey, never>; Returns: Json }
      get_bookmark_page: {
        Args: {
          p_before_at?: string
          p_before_id?: number
          p_plates: boolean
          p_profile: string
        }
        Returns: Json
      }
      get_comment_focus: {
        Args: { p_comment: number; p_meal: number }
        Returns: Json
      }
      get_comment_replies: {
        Args: { p_before_at?: string; p_before_id?: number; p_meal: number; p_parent: number }
        Returns: Json
      }
      get_comments_page: {
        Args: { p_before_at?: string; p_before_id?: number; p_meal: number }
        Returns: Json
      }
      get_eatmap: {
        Args: { p_include_total?: boolean; p_profile: string }
        Returns: Json
      }
      get_feed: { Args: { p_limit?: number }; Returns: Json }
      get_feed_page: {
        Args: { p_before_at?: string; p_before_id?: number }
        Returns: Json
      }
      get_follow_page: {
        Args: {
          p_before_at?: string
          p_before_id?: string
          p_following: boolean
          p_profile: string
        }
        Returns: Json
      }
      get_plate_leaderboard: {
        Args: { p_limit?: number; p_since?: string }
        Returns: {
          avatar_url: string
          display_name: string
          id: string
          plates: number
          username: string
        }[]
      }
      get_post: { Args: { p_meal_id: number }; Returns: Json }
      get_post_detail_v2: { Args: { p_meal: number }; Returns: Json }
      get_posts: {
        Args: {
          p_author_ids: string[]
          p_limit?: number
          p_meal_ids?: number[]
        }
        Returns: Json
      }
      get_profile_posts_page: {
        Args: { p_before_at?: string; p_before_id?: number; p_profile: string }
        Returns: Json
      }
      get_rankings_page: {
        Args: {
          p_day?: string
          p_meal_id?: number
          p_profile: string
          p_score?: number
          p_window_end?: string
          p_worst?: boolean
        }
        Returns: Json
      }
      get_raw_meat_alerts: {
        Args: { p_on: string }
        Returns: {
          dish_name: string
          food_id: number
          hall_name: string
          hall_slug: string
          last_reported_at: string
          menu_type_slug: string
          report_count: number
        }[]
      }
      get_want_to_try: { Args: { p_user_id: string }; Returns: Json }
      link_plate_scan_meal: {
        Args: {
          p_date: string
          p_items: Json
          p_meal_id: number
          p_menu: string
          p_scan: string
          p_user: string
        }
        Returns: undefined
      }
      link_plate_scan_meal_v2: {
        Args: {
          p_date: string
          p_items: Json
          p_meal_id: number
          p_menu: string
          p_scan: string
          p_user: string
        }
        Returns: string
      }
      log_meal: {
        Args: {
          p_caption?: string
          p_client_id?: string
          p_custom_title?: string
          p_dining_hall_id: number
          p_dish_ids: number[]
          p_eaten_on?: string
          p_meal: Database["public"]["Enums"]["meal_type"]
          p_photo_path?: string
          p_rank?: boolean
          p_tagged?: string[]
        }
        Returns: number
      }
      mark_activity_seen: { Args: Record<PropertyKey, never>; Returns: string }
      meal_save_counts: {
        Args: { p_meal_ids: number[] }
        Returns: {
          meal_id: number
          saves: number
        }[]
      }
      menu_embedding_targets: {
        Args: { p_model: string; p_prompt_version: number }
        Returns: {
          food_id: number
          name: string
          vector_key: string
        }[]
      }
      menu_embedding_targets_page: {
        Args: { p_after?: number; p_limit?: number; p_model: string; p_prompt_version: number }
        Returns: {
          food_id: number
          name: string
          vector_key: string
        }[]
      }
      profile_rank: {
        Args: { target: string }
        Returns: {
          dishes_ranked: number
          rank: number
          total_users: number
        }[]
      }
      publish_fixed_menu: {
        Args: { p_hall: string; p_fetched_at: string; p_items: Json }
        Returns: boolean
      }
      publish_menu_week: {
        Args: {
          p_days: Json
          p_fetched_at: string
          p_hall: string
          p_sunday: string
          p_version: number
        }
        Returns: undefined
      }
      rank_dish: {
        Args: {
          p_comment?: string
          p_comparisons?: Json
          p_dish_id: number
          p_meal_id?: number
          p_position: number
          p_sentiment: Database["public"]["Enums"]["sentiment"]
        }
        Returns: undefined
      }
      rank_plate: {
        Args: {
          p_comment?: string
          p_meal_id: number
          p_position: number
          p_sentiment: Database["public"]["Enums"]["sentiment"]
        }
        Returns: undefined
      }
      reconcile_menu_snapshots: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      remove_meal_photo: { Args: { p_meal_id: number }; Returns: undefined }
      save_plate_scan_vector: {
        Args: { p_scan: string; p_token: string; p_vector: Json }
        Returns: undefined
      }
      send_feedback: {
        Args: { p_body: string; p_page?: string }
        Returns: number
      }
      sentiment_score: {
        Args: {
          p_group_size: number
          p_position: number
          p_sentiment: Database["public"]["Enums"]["sentiment"]
        }
        Returns: number
      }
      set_meal_caption: {
        Args: { p_caption: string; p_meal_id: number }
        Returns: undefined
      }
      set_meal_tags: {
        Args: { p_meal_id: number; p_user_ids: string[] }
        Returns: undefined
      }
      set_plate_scan_vector_consent: {
        Args: { p_allow: boolean }
        Returns: string
      }
      soft_delete_comment: {
        Args: { p_comment_id: number }
        Returns: undefined
      }
      soft_delete_meal: { Args: { p_meal_id: number }; Returns: undefined }
      unblock_user: { Args: { p_user: string }; Returns: undefined }
      unregister_push_token: { Args: { p_token: string }; Returns: undefined }
      write_menu_embeddings: {
        Args: { p_lookups: Json; p_vectors: Json }
        Returns: number
      }
      write_tuned_dish_embeddings: {
        Args: { p_model: string; p_prompt_version: number; p_rows: Json }
        Returns: number
      }
    }
    Enums: {
      meal_type: "breakfast" | "lunch" | "dinner"
      rank_status: "pending" | "ranked" | "skipped" | "unrankable"
      sentiment: "liked" | "fine" | "disliked"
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
    Enums: {
      meal_type: ["breakfast", "lunch", "dinner"],
      rank_status: ["pending", "ranked", "skipped", "unrankable"],
      sentiment: ["liked", "fine", "disliked"],
    },
  },
} as const
