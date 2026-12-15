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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action: string
          company_id: string
          created_at: string
          details: Json | null
          entity_id: string | null
          entity_type: string | null
          id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          company_id: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          user_id?: string | null
        }
        Update: {
          action?: string
          company_id?: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_config: {
        Row: {
          agent_name: string
          company_id: string
          created_at: string
          default_model: string
          enabled: boolean
          history_limit: number
          id: string
          max_tokens: number
          openai_api_key: string | null
          system_prompt: string | null
          temperature: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_name?: string
          company_id: string
          created_at?: string
          default_model?: string
          enabled?: boolean
          history_limit?: number
          id?: string
          max_tokens?: number
          openai_api_key?: string | null
          system_prompt?: string | null
          temperature?: number
          updated_at?: string
        }
        Update: {
          agent_name?: string
          company_id?: string
          created_at?: string
          default_model?: string
          enabled?: boolean
          history_limit?: number
          id?: string
          max_tokens?: number
          openai_api_key?: string | null
          system_prompt?: string | null
          temperature?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_config_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_knowledge_docs: {
        Row: {
          company_id: string
          content_text: string | null
          created_at: string
          file_url: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          content_text?: string | null
          created_at?: string
          file_url?: string | null
          id?: string
          name: string
        }
        Update: {
          company_id?: string
          content_text?: string | null
          created_at?: string
          file_url?: string | null
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_knowledge_docs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_logs: {
        Row: {
          automation_id: string | null
          company_id: string
          contact_id: string | null
          created_at: string
          details: string | null
          executed_at: string
          id: string
          keyword_response_id: string | null
          result: string | null
        }
        ComputedFields: never
        Insert: {
          automation_id?: string | null
          company_id: string
          contact_id?: string | null
          created_at?: string
          details?: string | null
          executed_at?: string
          id?: string
          keyword_response_id?: string | null
          result?: string | null
        }
        Update: {
          automation_id?: string | null
          company_id?: string
          contact_id?: string | null
          created_at?: string
          details?: string | null
          executed_at?: string
          id?: string
          keyword_response_id?: string | null
          result?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "automation_logs_keyword_response_id_fkey"
            columns: ["keyword_response_id"]
            isOneToOne: false
            referencedRelation: "keyword_responses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_logs_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "automations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_logs_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      automations: {
        Row: {
          actions: Json | null
          company_id: string
          conditions: Json | null
          created_at: string
          event_type: string
          id: string
          is_active: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          actions?: Json | null
          company_id: string
          conditions?: Json | null
          created_at?: string
          event_type: string
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          actions?: Json | null
          company_id?: string
          conditions?: Json | null
          created_at?: string
          event_type?: string
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "automations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_recipients: {
        Row: {
          remote_message_id: string | null
          campaign_id: string
          company_id: string
          contact_id: string | null
          created_at: string
          error_message: string | null
          id: string
          resolved_message: string | null
          schedule_id: string | null
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          remote_message_id?: string | null
          campaign_id: string
          company_id: string
          contact_id?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          resolved_message?: string | null
          schedule_id?: string | null
          sent_at?: string | null
          status?: string
        }
        Update: {
          remote_message_id?: string | null
          campaign_id?: string
          company_id?: string
          contact_id?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          resolved_message?: string | null
          schedule_id?: string | null
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_recipients_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_recipients_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_recipients_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          allowed_end_time: string | null
          allowed_start_time: string | null
          company_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          daily_limit: number
          delay_max: number
          delay_min: number
          description: string | null
          error_count: number
          id: string
          instance_id: string | null
          message: string | null
          name: string
          pause_duration: number | null
          pause_every: number | null
          recipient_tag_id: string | null
          recipient_type: string | null
          scheduled_at: string | null
          sent_count: number
          started_at: string | null
          status: string
          template_id: string | null
          total_recipients: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed_end_time?: string | null
          allowed_start_time?: string | null
          company_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          daily_limit?: number
          delay_max?: number
          delay_min?: number
          description?: string | null
          error_count?: number
          id?: string
          instance_id?: string | null
          message?: string | null
          name: string
          pause_duration?: number | null
          pause_every?: number | null
          recipient_tag_id?: string | null
          recipient_type?: string | null
          scheduled_at?: string | null
          sent_count?: number
          started_at?: string | null
          status?: string
          template_id?: string | null
          total_recipients?: number
          updated_at?: string
        }
        Update: {
          allowed_end_time?: string | null
          allowed_start_time?: string | null
          company_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          daily_limit?: number
          delay_max?: number
          delay_min?: number
          description?: string | null
          error_count?: number
          id?: string
          instance_id?: string | null
          message?: string | null
          name?: string
          pause_duration?: number | null
          pause_every?: number | null
          recipient_tag_id?: string | null
          recipient_type?: string | null
          scheduled_at?: string | null
          sent_count?: number
          started_at?: string | null
          status?: string
          template_id?: string | null
          total_recipients?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_recipient_tag_id_fkey"
            columns: ["recipient_tag_id"]
            isOneToOne: false
            referencedRelation: "tags"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "templates"
            referencedColumns: ["id"]
          },
        ]
      }
      chatbot_blocks: {
        Row: {
          company_id: string
          config: Json | null
          created_at: string
          flow_id: string
          id: string
          position_x: number
          position_y: number
          type: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          config?: Json | null
          created_at?: string
          flow_id: string
          id?: string
          position_x?: number
          position_y?: number
          type: string
        }
        Update: {
          company_id?: string
          config?: Json | null
          created_at?: string
          flow_id?: string
          id?: string
          position_x?: number
          position_y?: number
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "chatbot_blocks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chatbot_blocks_flow_id_fkey"
            columns: ["flow_id"]
            isOneToOne: false
            referencedRelation: "chatbot_flows"
            referencedColumns: ["id"]
          },
        ]
      }
      chatbot_connections: {
        Row: {
          company_id: string
          condition_value: string | null
          created_at: string
          flow_id: string
          from_block_id: string
          id: string
          option_label: string | null
          to_block_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          condition_value?: string | null
          created_at?: string
          flow_id: string
          from_block_id: string
          id?: string
          option_label?: string | null
          to_block_id: string
        }
        Update: {
          company_id?: string
          condition_value?: string | null
          created_at?: string
          flow_id?: string
          from_block_id?: string
          id?: string
          option_label?: string | null
          to_block_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chatbot_connections_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chatbot_connections_flow_id_fkey"
            columns: ["flow_id"]
            isOneToOne: false
            referencedRelation: "chatbot_flows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chatbot_connections_from_block_id_fkey"
            columns: ["from_block_id"]
            isOneToOne: false
            referencedRelation: "chatbot_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chatbot_connections_to_block_id_fkey"
            columns: ["to_block_id"]
            isOneToOne: false
            referencedRelation: "chatbot_blocks"
            referencedColumns: ["id"]
          },
        ]
      }
      chatbot_flows: {
        Row: {
          company_id: string
          created_at: string
          description: string | null
          id: string
          instance_id: string | null
          name: string
          status: string
          trigger_type: string | null
          trigger_value: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          description?: string | null
          id?: string
          instance_id?: string | null
          name: string
          status?: string
          trigger_type?: string | null
          trigger_value?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          description?: string | null
          id?: string
          instance_id?: string | null
          name?: string
          status?: string
          trigger_type?: string | null
          trigger_value?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chatbot_flows_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chatbot_flows_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "instances"
            referencedColumns: ["id"]
          },
        ]
      }
      chatbot_sessions: {
        Row: {
          company_id: string
          contact_id: string
          current_block_id: string | null
          flow_id: string
          id: string
          started_at: string
          status: string
          updated_at: string
          variables: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          company_id: string
          contact_id: string
          current_block_id?: string | null
          flow_id: string
          id?: string
          started_at?: string
          status?: string
          updated_at?: string
          variables?: NonNullable<Json>
        }
        Update: {
          company_id?: string
          contact_id?: string
          current_block_id?: string | null
          flow_id?: string
          id?: string
          started_at?: string
          status?: string
          updated_at?: string
          variables?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "chatbot_sessions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chatbot_sessions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chatbot_sessions_current_block_id_fkey"
            columns: ["current_block_id"]
            isOneToOne: false
            referencedRelation: "chatbot_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chatbot_sessions_flow_id_fkey"
            columns: ["flow_id"]
            isOneToOne: false
            referencedRelation: "chatbot_flows"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          address: string | null
          cnpj: string | null
          created_at: string
          id: string
          logo_url: string | null
          name: string
          plan: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          cnpj?: string | null
          created_at?: string
          id?: string
          logo_url?: string | null
          name: string
          plan?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          cnpj?: string | null
          created_at?: string
          id?: string
          logo_url?: string | null
          name?: string
          plan?: string
          updated_at?: string
        }
        Relationships: []
      }
      contact_custom_values: {
        Row: {
          company_id: string
          contact_id: string
          created_at: string
          custom_field_id: string
          id: string
          value: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          contact_id: string
          created_at?: string
          custom_field_id: string
          id?: string
          value?: string | null
        }
        Update: {
          company_id?: string
          contact_id?: string
          created_at?: string
          custom_field_id?: string
          id?: string
          value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contact_custom_values_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_custom_values_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_custom_values_custom_field_id_fkey"
            columns: ["custom_field_id"]
            isOneToOne: false
            referencedRelation: "custom_fields"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_tags: {
        Row: {
          company_id: string
          contact_id: string
          created_at: string
          id: string
          tag_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          contact_id: string
          created_at?: string
          id?: string
          tag_id: string
        }
        Update: {
          company_id?: string
          contact_id?: string
          created_at?: string
          id?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_tags_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_tags_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tags"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          birth_date: string | null
          bsuid: string | null
          city: string | null
          company_id: string
          company_name: string | null
          cpf_cnpj: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          phone: string
          state: string | null
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          birth_date?: string | null
          bsuid?: string | null
          city?: string | null
          company_id: string
          company_name?: string | null
          cpf_cnpj?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          phone: string
          state?: string | null
          updated_at?: string
          username?: string | null
        }
        Update: {
          birth_date?: string | null
          bsuid?: string | null
          city?: string | null
          company_id?: string
          company_name?: string | null
          cpf_cnpj?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string
          state?: string | null
          updated_at?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contacts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          last_inbound_at: string | null
          assigned_user_id: string | null
          company_id: string
          contact_id: string
          created_at: string
          id: string
          instance_id: string | null
          is_group: boolean
          last_message: string | null
          last_message_at: string | null
          queue_id: string | null
          remote_jid: string | null
          status: string
          unread_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          last_inbound_at?: string | null
          assigned_user_id?: string | null
          company_id: string
          contact_id: string
          created_at?: string
          id?: string
          instance_id?: string | null
          is_group?: boolean
          last_message?: string | null
          last_message_at?: string | null
          queue_id?: string | null
          remote_jid?: string | null
          status?: string
          unread_count?: number
          updated_at?: string
        }
        Update: {
          last_inbound_at?: string | null
          assigned_user_id?: string | null
          company_id?: string
          contact_id?: string
          created_at?: string
          id?: string
          instance_id?: string | null
          is_group?: boolean
          last_message?: string | null
          last_message_at?: string | null
          queue_id?: string | null
          remote_jid?: string | null
          status?: string
          unread_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_assigned_user_id_fkey"
            columns: ["assigned_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_queue_id_fkey"
            columns: ["queue_id"]
            isOneToOne: false
            referencedRelation: "queues"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_fields: {
        Row: {
          company_id: string
          created_at: string
          field_key: string
          field_type: string
          id: string
          name: string
          options: Json | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          field_key: string
          field_type: string
          id?: string
          name: string
          options?: Json | null
        }
        Update: {
          company_id?: string
          created_at?: string
          field_key?: string
          field_type?: string
          id?: string
          name?: string
          options?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "custom_fields_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_history: {
        Row: {
          company_id: string
          created_at: string
          deal_id: string
          from_stage_id: string | null
          id: string
          moved_by_user_id: string | null
          to_stage_id: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          deal_id: string
          from_stage_id?: string | null
          id?: string
          moved_by_user_id?: string | null
          to_stage_id?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          deal_id?: string
          from_stage_id?: string | null
          id?: string
          moved_by_user_id?: string | null
          to_stage_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deal_history_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_history_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_history_from_stage_id_fkey"
            columns: ["from_stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_history_moved_by_user_id_fkey"
            columns: ["moved_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_history_to_stage_id_fkey"
            columns: ["to_stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      deals: {
        Row: {
          assigned_user_id: string | null
          company_id: string
          contact_id: string
          conversation_id: string | null
          created_at: string
          id: string
          notes: string | null
          pipeline_stage_id: string | null
          title: string
          updated_at: string
          value: number
        }
        ComputedFields: never
        Insert: {
          assigned_user_id?: string | null
          company_id: string
          contact_id: string
          conversation_id?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          pipeline_stage_id?: string | null
          title: string
          updated_at?: string
          value?: number
        }
        Update: {
          assigned_user_id?: string | null
          company_id?: string
          contact_id?: string
          conversation_id?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          pipeline_stage_id?: string | null
          title?: string
          updated_at?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "deals_assigned_user_id_fkey"
            columns: ["assigned_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_pipeline_stage_id_fkey"
            columns: ["pipeline_stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      instances: {
        Row: {
          provider: string
          meta_phone_number_id: string | null
          meta_waba_id: string | null
          meta_display_phone: string | null
          meta_access_token: string | null
          assigned_user_id: string | null
          company_id: string
          created_at: string
          evolution_apikey: string | null
          evolution_url: string | null
          id: string
          instance_name: string
          last_activity: string | null
          name: string
          phone_number: string | null
          status: string
          updated_at: string
          webhook_last_event_at: string | null
          webhook_url: string | null
        }
        ComputedFields: never
        Insert: {
          provider?: string
          meta_phone_number_id?: string | null
          meta_waba_id?: string | null
          meta_display_phone?: string | null
          meta_access_token?: string | null
          assigned_user_id?: string | null
          company_id: string
          created_at?: string
          evolution_apikey?: string | null
          evolution_url?: string | null
          id?: string
          instance_name: string
          last_activity?: string | null
          name: string
          phone_number?: string | null
          status?: string
          updated_at?: string
          webhook_last_event_at?: string | null
          webhook_url?: string | null
        }
        Update: {
          provider?: string
          meta_phone_number_id?: string | null
          meta_waba_id?: string | null
          meta_display_phone?: string | null
          meta_access_token?: string | null
          assigned_user_id?: string | null
          company_id?: string
          created_at?: string
          evolution_apikey?: string | null
          evolution_url?: string | null
          id?: string
          instance_name?: string
          last_activity?: string | null
          name?: string
          phone_number?: string | null
          status?: string
          updated_at?: string
          webhook_last_event_at?: string | null
          webhook_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "instances_assigned_user_id_fkey"
            columns: ["assigned_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instances_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_notes: {
        Row: {
          company_id: string
          content: string
          conversation_id: string
          created_at: string
          id: string
          mentioned_user_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          mentioned_user_id?: string | null
          user_id?: string | null
        }
        Update: {
          company_id?: string
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          mentioned_user_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "internal_notes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_notes_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_notes_mentioned_user_id_fkey"
            columns: ["mentioned_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      keyword_responses: {
        Row: {
          company_id: string
          created_at: string
          id: string
          instance_id: string | null
          is_active: boolean
          keyword: string
          match_type: string
          response_media_url: string | null
          response_text: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          instance_id?: string | null
          is_active?: boolean
          keyword: string
          match_type?: string
          response_media_url?: string | null
          response_text?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          instance_id?: string | null
          is_active?: boolean
          keyword?: string
          match_type?: string
          response_media_url?: string | null
          response_text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "keyword_responses_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "keyword_responses_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "instances"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          bot_choice: string | null
          edited_at: string | null
          original_text: string | null
          caption: string | null
          company_id: string
          content: string | null
          conversation_id: string
          created_at: string
          file_name: string | null
          from_me: boolean
          id: string
          media_mime_type: string | null
          media_url: string | null
          message_type: string
          participant_jid: string | null
          participant_name: string | null
          origin: string | null
          sent_by_user_id: string | null
          remote_message_id: string | null
          reply_to_message_id: string | null
          status: string
          timestamp: string | null
          transcript: string | null
        }
        ComputedFields: never
        Insert: {
          bot_choice?: string | null
          edited_at?: string | null
          original_text?: string | null
          caption?: string | null
          company_id: string
          content?: string | null
          conversation_id: string
          created_at?: string
          file_name?: string | null
          from_me: boolean
          id?: string
          media_mime_type?: string | null
          media_url?: string | null
          message_type?: string
          participant_jid?: string | null
          participant_name?: string | null
          origin?: string | null
          sent_by_user_id?: string | null
          remote_message_id?: string | null
          reply_to_message_id?: string | null
          status?: string
          timestamp?: string | null
          transcript?: string | null
        }
        Update: {
          bot_choice?: string | null
          edited_at?: string | null
          original_text?: string | null
          caption?: string | null
          company_id?: string
          content?: string | null
          conversation_id?: string
          created_at?: string
          file_name?: string | null
          from_me?: boolean
          id?: string
          media_mime_type?: string | null
          media_url?: string | null
          message_type?: string
          participant_jid?: string | null
          participant_name?: string | null
          origin?: string | null
          sent_by_user_id?: string | null
          remote_message_id?: string | null
          reply_to_message_id?: string | null
          status?: string
          timestamp?: string | null
          transcript?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_reply_to_message_id_fkey"
            columns: ["reply_to_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sent_by_user_id_fkey"
            columns: ["sent_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_reads: {
        Row: {
          log_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          log_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          log_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pipeline_stages: {
        Row: {
          color: string
          company_id: string
          created_at: string
          id: string
          name: string
          position: number
        }
        ComputedFields: never
        Insert: {
          color?: string
          company_id: string
          created_at?: string
          id?: string
          name: string
          position: number
        }
        Update: {
          color?: string
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_stages_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          meta_app_secret: string | null
          meta_verify_token: string | null
          meta_graph_version: string
          created_at: string
          evolution_api_key: string | null
          evolution_url: string | null
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          meta_app_secret?: string | null
          meta_verify_token?: string | null
          meta_graph_version?: string
          created_at?: string
          evolution_api_key?: string | null
          evolution_url?: string | null
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          meta_app_secret?: string | null
          meta_verify_token?: string | null
          meta_graph_version?: string
          created_at?: string
          evolution_api_key?: string | null
          evolution_url?: string | null
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      queue_users: {
        Row: {
          company_id: string
          created_at: string
          id: string
          queue_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          queue_id: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          queue_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "queue_users_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "queue_users_queue_id_fkey"
            columns: ["queue_id"]
            isOneToOne: false
            referencedRelation: "queues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "queue_users_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      queues: {
        Row: {
          color: string
          company_id: string
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          company_id: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          color?: string
          company_id?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "queues_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_executions: {
        Row: {
          company_id: string
          created_at: string
          details: string | null
          executed_at: string
          id: string
          schedule_id: string
          status: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          details?: string | null
          executed_at?: string
          id?: string
          schedule_id: string
          status?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          details?: string | null
          executed_at?: string
          id?: string
          schedule_id?: string
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "schedule_executions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_executions_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      schedules: {
        Row: {
          campaign_id: string | null
          company_id: string
          contact_id: string | null
          created_at: string
          created_by: string | null
          id: string
          instance_id: string | null
          locked_until: string | null
          message: string | null
          monthly_day: number | null
          next_run_at: string | null
          schedule_type: string
          scheduled_date: string | null
          scheduled_time: string | null
          status: string
          template_id: string | null
          updated_at: string
          weekly_days: Json | null
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          company_id: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          instance_id?: string | null
          locked_until?: string | null
          message?: string | null
          monthly_day?: number | null
          next_run_at?: string | null
          schedule_type: string
          scheduled_date?: string | null
          scheduled_time?: string | null
          status?: string
          template_id?: string | null
          updated_at?: string
          weekly_days?: Json | null
        }
        Update: {
          campaign_id?: string | null
          company_id?: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          instance_id?: string | null
          locked_until?: string | null
          message?: string | null
          monthly_day?: number | null
          next_run_at?: string | null
          schedule_type?: string
          scheduled_date?: string | null
          scheduled_time?: string | null
          status?: string
          template_id?: string | null
          updated_at?: string
          weekly_days?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "schedules_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedules_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedules_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedules_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedules_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "templates"
            referencedColumns: ["id"]
          },
        ]
      }
      tags: {
        Row: {
          color: string
          company_id: string
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          company_id: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          color?: string
          company_id?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "tags_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      templates: {
        Row: {
          source: string
          meta_template_id: string | null
          meta_name: string | null
          meta_language: string | null
          meta_status: string | null
          meta_category: string | null
          meta_waba_id: string | null
          meta_components: Json | null
          meta_variables: Json
          body: string
          category: string | null
          company_id: string
          created_at: string
          id: string
          media_type: string
          media_url: string | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          source?: string
          meta_template_id?: string | null
          meta_name?: string | null
          meta_language?: string | null
          meta_status?: string | null
          meta_category?: string | null
          meta_waba_id?: string | null
          meta_components?: Json | null
          meta_variables?: Json
          body: string
          category?: string | null
          company_id: string
          created_at?: string
          id?: string
          media_type?: string
          media_url?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          source?: string
          meta_template_id?: string | null
          meta_name?: string | null
          meta_language?: string | null
          meta_status?: string | null
          meta_category?: string | null
          meta_waba_id?: string | null
          meta_components?: Json | null
          meta_variables?: Json
          body?: string
          category?: string | null
          company_id?: string
          created_at?: string
          id?: string
          media_type?: string
          media_url?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "templates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          avatar_url: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          email: string
          id: string
          is_active: boolean
          name: string
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          email: string
          id: string
          is_active?: boolean
          name: string
          role?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string
          id?: string
          is_active?: boolean
          name?: string
          role?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "users_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "users_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_events: {
        Row: {
          company_id: string | null
          created_at: string
          error_message: string | null
          event_type: string
          id: string
          instance_id: string | null
          instance_name: string | null
          payload: Json | null
          success: boolean
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          error_message?: string | null
          event_type: string
          id?: string
          instance_id?: string | null
          instance_name?: string | null
          payload?: Json | null
          success?: boolean
        }
        Update: {
          company_id?: string | null
          created_at?: string
          error_message?: string | null
          event_type?: string
          id?: string
          instance_id?: string | null
          instance_name?: string | null
          payload?: Json | null
          success?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "webhook_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "webhook_events_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "instances"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      move_conversation_messages: { Args: { p_keep: string; p_from: string }; Returns: number }
      users_with_mfa: { Args: never; Returns: string[] }
      verify_cron_secret: { Args: { p_secret: string }; Returns: boolean }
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
