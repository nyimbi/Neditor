#[cfg(test)]
use serde_json::{json, Value};
#[cfg(test)]
use std::{collections::BTreeSet, fs, path::Path, path::PathBuf};

mod ai;
mod ai_cleanup;
mod ai_humanizer;
mod applescript;
mod assets;
mod audit;
mod backlinks;
mod bibliography;
mod block_refs;
mod calculations;
mod capture;
mod citation_discovery;
mod citations_csl;
pub mod cli;
mod cli_ipc;
mod clipboard_export;
mod compile_options;
mod compiler;
mod compiler_support;
mod compiler_types;
mod continuity_camera;
mod csl_styles;
mod daily_notes;
mod data_exchange;
mod deep_link;
mod diagnostics;
mod diagnostics_types;
mod dialect;
mod document_ast;
mod document_compare;
mod embeds;
mod export;
mod export_commands;
mod export_media;
mod fields;
mod filesystem;
mod filesystem_watch;
mod footnotes;
mod format;
mod front_matter;
mod generated_sections;
mod git;
mod git_support;
mod git_types;
mod google_auth;
mod html_preview;
mod incremental;
mod indexing;
mod ipc_error;
mod layout;
mod link_graph;
mod link_index;
mod link_validation;
mod local_agents;
mod macos_services;
mod mail_merge;
mod manifest;
mod markdown_tables;
mod memory_store;
mod menubar_helper;
mod net_guard;
mod paged_document;
mod pandoc_import;
mod preview_themes;
mod provenance;
mod publish_send;
mod readability;
mod redaction;
mod references;
mod review;
mod review_store;
mod rfp_import;
mod rich_blocks;
mod search;
mod share;
mod share_review;
mod snapshot;
mod snapshot_metadata;
mod snapshot_storage;
mod source_mapping;
mod table_cells;
mod tables;
mod task_aggregator;
mod track_changes;
mod transform_install;
mod transforms;
mod tts;
mod utils;
mod validation;
mod variables;
mod visual;
mod webhooks;
mod workspace_files;

use ai::complete::ai_complete;
use ai::gateway::{ai_cancel, ai_generate, AiState};
use ai::image_gen::ai_generate_image;
use ai::index::{ai_search, index_cancel, index_open, index_status};
use ai::keys::{ai_delete_key, ai_has_key, ai_set_key};
use ai::ledger::{ai_list_runs, ai_record_run};
use ai::local::detect::ai_detect_runtimes;
use ai::local::health::{ai_probe_model, ai_system_memory};
use ai::local::manage::{ai_delete_model, ai_pull_model, ai_recommended_models};
use ai::local::models::ai_list_models;
use ai::local::registry::ai_local_models;
use ai::local::request::ai_unload_all;
use ai::policy::{
    ai_get_policy, ai_request_remote_consent, ai_revoke_remote, ai_set_local_only, ai_set_url_trust,
};
use ai_cleanup::cleanup_ai_paste;
#[cfg(test)]
use ai_cleanup::AiCleanupRequest;
use ai_humanizer::get_humanize_prompt;
use audit::{read_audit_log, record_audit_event};
use backlinks::{check_document_approval, find_backlinks, find_unlinked_mentions};
use block_refs::resolve_block_reference;
use citation_discovery::{
    download_citation_source, list_citation_sources, lookup_doi, search_citation_sources,
};
use cli::{
    cli_deploy_plan, configure_default_markdown_reader, create_support_bundle,
    default_markdown_reader_plan, deploy_cli, pending_cli_open_paths,
};
use cli_ipc::{cli_queue_file_path, drain_cli_open_queue, register_instance};
use clipboard_export::{copy_export_as_html, copy_export_as_rich_text};
#[cfg(test)]
use compiler::compile;
use compiler::{compile_document, compile_document_with_options, run_transform};
pub(crate) use compiler::{compile_for_export, compile_with_options};
pub(crate) use compiler_types::{
    CompileRequest, CompileResponse, ExportManifest, Heading, IncludeEdge, SourceMapEntry,
};
use continuity_camera::insert_from_continuity_camera;
use csl_styles::list_installed_csl_styles;
use daily_notes::{list_daily_notes, open_daily_note};
use data_exchange::{export_markdown_tables, fetch_rest_source, import_spreadsheet_table};
pub(crate) use diagnostics::{diag, DocumentDiagnostic};
#[cfg(test)]
use document_ast::DocumentBlock;
use document_compare::compare_documents;
#[cfg(test)]
use export::{
    render_blog_publish_package_bytes, render_docx_bytes, render_epub_bytes, render_full_html,
    render_google_docs_package_bytes, render_latex_bytes, render_markdown_bundle_bytes,
    render_pdf_bytes, render_pptx_bytes,
};
use export_commands::{export_document, prepare_for_export, prepare_google_docs_live_import};
#[cfg(test)]
use export_commands::{ExportRequest, GoogleDocsLiveImportRequest, PrepareExportRequest};
use filesystem::{
    copy_data_source_file, duplicate_file, file_metadata, open_file, read_file,
    read_showcase_document, rename_file, reveal_path, save_file, save_file_as, FileResponse,
};
#[cfg(test)]
use filesystem::{
    CopyDataSourceFileRequest, DuplicateFileRequest, RenameFileRequest, SaveFileRequest,
};
#[cfg(all(test, feature = "native-watch"))]
use filesystem_watch::notify_event_should_emit;
#[cfg(test)]
use filesystem_watch::WatchFileRequest;
use filesystem_watch::{start_file_watcher, stop_file_watcher, watch_file, FileWatcherState};
use git::{
    commit_document_changes, get_git_status, git_diff, git_history, git_show_file,
    restore_git_revision, tag_release,
};
#[cfg(test)]
use git_support::run_git;
#[cfg(test)]
use git_types::{GitCommitRequest, GitPathRequest, GitRestoreRequest, GitTagRequest};
use google_auth::{
    cancel_google_oauth_sign_in, poll_google_oauth_sign_in, start_google_oauth_sign_in,
    GoogleAuthState,
};
use link_graph::build_workspace_link_graph;
use local_agents::{import_local_agent_response, prepare_local_agent_handoff};
use mail_merge::{preview_mail_merge, run_mail_merge};
use pandoc_import::import_document;
use preview_themes::{
    list_preview_themes, open_user_themes_dir, read_preview_theme_css, unwatch_preview_theme,
    watch_preview_theme, PreviewThemeWatcherState,
};
use publish_send::publish_send;
use readability::analyze_readability;
use rfp_import::import_rfp_source;
use search::search_workspace;
use snapshot::{create_release, create_snapshot, list_snapshots, restore_snapshot};
use task_aggregator::collect_workspace_tasks;
use tauri::{
    menu::{Menu, MenuItemBuilder, SubmenuBuilder},
    AppHandle, Emitter, Manager, Runtime,
};
use track_changes::{
    accept_all_suggestions, accept_suggestion, create_delete_suggestion, create_insert_suggestion,
    list_suggestions, reject_all_suggestions, reject_suggestion,
};
use transform_install::{install_transform_handlers, list_transform_handler_installers};
use transforms::external::{list_transform_engines, run_external_transform};

/// No-op IPC command called by the frontend immediately after first paint to
/// hint which transform engines will be used.  The call site triggers lazy
/// trust-store initialization and JIT-loads the transform engine list into
/// OS file-system caches — making the first real compile faster.
#[tauri::command]
fn warmup_transforms(_names: Vec<String>) {}
#[cfg(test)]
use transforms::external::{run_external_transform_inner, ExternalTransformRequest};
#[cfg(test)]
use transforms::renderer::supported_transform;
#[cfg(test)]
use transforms::trust_store::TransformTrustStore as TrustStore;
use transforms::trust_store::{
    list_trusted_engines, revoke_external_engine, trust_external_engine, TransformTrustStore,
};
use tts::{
    download_tts_model, inspect_native_tts, read_text_aloud, stop_text_aloud, NativeTtsState,
};
pub(crate) use utils::{
    escape_css, escape_html, escape_pdf, escape_xml, format_value, metadata_lookup,
    metadata_string, metadata_string_list, path_to_string, render_export_template, sha256_hex,
    sha256_uri, value_to_string,
};
use webhooks::fire_webhook;
use workspace_files::list_workspace_files;
#[cfg(test)]
use workspace_files::WorkspaceFileRequest;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // On macOS the native menu bar is the primary UI; on Windows/Linux the
    // in-app menu bar (rendered in Vue) is used instead.
    #[cfg(target_os = "macos")]
    let builder = tauri::Builder::default()
        .menu(build_neditor_menu)
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if id.starts_with("neditor-") {
                let _ = app.emit("neditor-menu-command", id);
            }
        });
    #[cfg(not(target_os = "macos"))]
    let builder = tauri::Builder::default();
    builder
        .manage(TransformTrustStore::load_or_default())
        .manage(FileWatcherState::default())
        .manage(GoogleAuthState::default())
        .manage(NativeTtsState::default())
        .manage(PreviewThemeWatcherState::default())
        .manage(AiState::default())
        .manage(std::sync::Arc::new(ai::index::IndexJobs::default()))
        .manage(menubar_helper::MenubarHelperState::new())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_updater::Builder::default().build())
        .setup(|app| {
            write_desktop_smoke_report(app);
            deep_link::setup_deep_link_handler(&app.handle().clone());
            macos_services::setup_services(&app.handle().clone());
            applescript::setup_applescript_handlers(&app.handle().clone());
            menubar_helper::setup_tray(&app.handle().clone())?;
            menubar_helper::setup_window_close_interceptor(&app.handle().clone());
            menubar_helper::spawn_warm_webview(&app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_file,
            ai_generate,
            ai_complete,
            capture::capture_note,
            format::format_profile_save,
            format::format_profile_apply,
            assets::import_asset,
            assets::audit_assets,
            assets::trash_asset,
            index_open,
            index_status,
            index_cancel,
            ai_search,
            memory_store::memory_load,
            memory_store::memory_save,
            visual::visual_prepare_trace_image,
            visual::visual_save_asset,
            review_store::review_load,
            review_store::review_save,
            review_store::review_move,
            ai_generate_image,
            ai_cancel,
            ai_set_key,
            ai_delete_key,
            ai_has_key,
            ai_get_policy,
            ai_request_remote_consent,
            ai_revoke_remote,
            ai_set_local_only,
            ai_set_url_trust,
            ai_local_models,
            ai_probe_model,
            ai_system_memory,
            ai_detect_runtimes,
            ai_pull_model,
            ai_delete_model,
            ai_recommended_models,
            ai_unload_all,
            ai_list_models,
            ai_record_run,
            ai_list_runs,
            publish_send,
            read_file,
            read_showcase_document,
            save_file_as,
            save_file,
            watch_file,
            start_file_watcher,
            stop_file_watcher,
            rename_file,
            duplicate_file,
            copy_data_source_file,
            reveal_path,
            file_metadata,
            pending_cli_open_paths,
            cli_deploy_plan,
            deploy_cli,
            default_markdown_reader_plan,
            configure_default_markdown_reader,
            create_support_bundle,
            list_workspace_files,
            compile_document,
            compile_document_with_options,
            export_document,
            prepare_for_export,
            prepare_google_docs_live_import,
            import_spreadsheet_table,
            export_markdown_tables,
            start_google_oauth_sign_in,
            poll_google_oauth_sign_in,
            cancel_google_oauth_sign_in,
            import_rfp_source,
            prepare_local_agent_handoff,
            import_local_agent_response,
            create_snapshot,
            create_release,
            list_snapshots,
            restore_snapshot,
            get_git_status,
            git_history,
            git_diff,
            git_show_file,
            commit_document_changes,
            tag_release,
            restore_git_revision,
            list_transform_engines,
            list_transform_handler_installers,
            install_transform_handlers,
            run_transform,
            run_external_transform,
            trust_external_engine,
            revoke_external_engine,
            list_trusted_engines,
            cleanup_ai_paste,
            search_citation_sources,
            download_citation_source,
            list_citation_sources,
            inspect_native_tts,
            download_tts_model,
            read_text_aloud,
            stop_text_aloud,
            write_desktop_ui_smoke_report,
            desktop_workflow_smoke_enabled,
            desktop_workflow_smoke_autorun_enabled,
            desktop_workflow_smoke_file_path,
            desktop_workflow_smoke_named_path,
            desktop_workflow_smoke_export_path,
            emit_desktop_workflow_smoke_menu_command,
            write_desktop_workflow_smoke_report,
            register_instance,
            drain_cli_open_queue,
            cli_queue_file_path,
            search_workspace,
            lookup_doi,
            import_document,
            run_mail_merge,
            share::share_build_packet,
            preview_mail_merge,
            fire_webhook,
            record_audit_event,
            read_audit_log,
            get_humanize_prompt,
            compare_documents,
            find_backlinks,
            find_unlinked_mentions,
            check_document_approval,
            fetch_rest_source,
            analyze_readability,
            open_daily_note,
            list_daily_notes,
            collect_workspace_tasks,
            list_installed_csl_styles,
            build_workspace_link_graph,
            resolve_block_reference,
            create_delete_suggestion,
            create_insert_suggestion,
            accept_suggestion,
            reject_suggestion,
            accept_all_suggestions,
            reject_all_suggestions,
            list_suggestions,
            copy_export_as_html,
            copy_export_as_rich_text,
            list_preview_themes,
            read_preview_theme_css,
            open_user_themes_dir,
            watch_preview_theme,
            unwatch_preview_theme,
            warmup_transforms,
            insert_from_continuity_camera,
            menubar_helper::set_keep_in_menu_bar,
            menubar_helper::update_menubar_recent_files
        ])
        .run(tauri::generate_context!())
        .expect("error while running NEditor");
}

fn build_neditor_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let export_menu = SubmenuBuilder::new(app, "Export")
        .item(&menu_item(app, "neditor-export-html", "HTML Export")?)
        .separator()
        .item(&menu_item(
            app,
            "neditor-prepare-export",
            "Prepare for Export",
        )?)
        .item(&menu_item(
            app,
            "neditor-export-current",
            "Export Selected Target",
        )?)
        .separator()
        .item(&menu_item(
            app,
            "neditor-open-publishing-handoff",
            "Open Publishing Handoff",
        )?)
        .item(&menu_item(
            app,
            "neditor-prepare-publishing-handoff",
            "Prepare Publishing Packet",
        )?)
        .item(&menu_item(
            app,
            "neditor-copy-publishing-payload",
            "Copy Publishing Payload",
        )?)
        .item(&menu_item(
            app,
            "neditor-copy-publishing-content",
            "Copy Publishing Content",
        )?)
        .separator()
        .item(&menu_item(app, "neditor-export-pdf", "PDF Export")?)
        .item(&menu_item(app, "neditor-export-docx", "DOCX Export")?)
        .item(&menu_item(app, "neditor-export-pptx", "PPTX Export")?)
        .item(&menu_item(
            app,
            "neditor-export-markdown-bundle",
            "Markdown Bundle Export",
        )?)
        .item(&menu_item(
            app,
            "neditor-export-blog",
            "Blog Package Export",
        )?)
        .item(&menu_item(
            app,
            "neditor-export-substack",
            "Substack Package Export",
        )?)
        .item(&menu_item(app, "neditor-export-latex", "LaTeX Export")?)
        .separator()
        .item(&menu_item(
            app,
            "neditor-configure-google-docs",
            "Configure Google Docs Sign-In",
        )?)
        .item(&menu_item(
            app,
            "neditor-sign-in-google",
            "Sign in with Google",
        )?)
        .item(&menu_item(
            app,
            "neditor-import-google-docs",
            "Import Current Document to Google Docs",
        )?)
        .separator()
        .item(&menu_item(
            app,
            "neditor-export-google-docs",
            "Google Docs Package Export",
        )?)
        .item(&menu_item(app, "neditor-export-epub", "EPUB Export")?)
        .build()?;

    let file_menu = SubmenuBuilder::new(app, "File")
        .item(&menu_item(app, "neditor-new-document", "New Document")?)
        .item(&menu_item(app, "neditor-open-document", "Open Document")?)
        .separator()
        .item(&menu_item(app, "neditor-save-document", "Save Document")?)
        .item(&menu_item(
            app,
            "neditor-save-document-as",
            "Save Document As",
        )?)
        .separator()
        .item(&menu_item(
            app,
            "neditor-rename-document",
            "Rename Document",
        )?)
        .item(&menu_item(
            app,
            "neditor-duplicate-document",
            "Duplicate Document",
        )?)
        .item(&menu_item(
            app,
            "neditor-create-snapshot",
            "Create Snapshot",
        )?)
        .separator()
        .item(&export_menu)
        .separator()
        .item(&menu_item(app, "neditor-open-folder", "Open Folder")?)
        .item(&menu_item(app, "neditor-save-workspace", "Save Workspace")?)
        .separator()
        .item(&menu_item(
            app,
            "neditor-deploy-cli",
            "Deploy CLI Globally",
        )?)
        .separator()
        .close_window()
        .build()?;

    let edit_menu = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .separator()
        .item(&menu_item(app, "neditor-open-search", "Find and Replace")?)
        .build()?;

    let view_menu = SubmenuBuilder::new(app, "View")
        .item(&menu_item(app, "neditor-mode-split", "Split View")?)
        .item(&menu_item(app, "neditor-mode-source", "Source Only")?)
        .item(&menu_item(app, "neditor-mode-preview", "Preview Only")?)
        .item(&menu_item(app, "neditor-mode-focus", "Focus Mode")?)
        .item(&menu_item(app, "neditor-mode-outline", "Outline Mode")?)
        .item(&menu_item(app, "neditor-mode-export", "Export Preview")?)
        .separator()
        .item(&menu_item(
            app,
            "neditor-maximize-writing-space",
            "Maximize Writing Space",
        )?)
        .item(&menu_item(
            app,
            "neditor-restore-writing-layout",
            "Restore Writing Layout",
        )?)
        .separator()
        .item(&menu_item(app, "neditor-show-outline", "Document Outline")?)
        .item(&menu_item(app, "neditor-show-exports", "Export Panel")?)
        .separator()
        .fullscreen()
        .build()?;

    let document_wizards_menu = SubmenuBuilder::new(app, "Document Wizards")
        .item(&menu_item(
            app,
            "neditor-open-document-wizards",
            "Open Wizard Hub",
        )?)
        .separator()
        .item(&menu_item(app, "neditor-wizard-proposal", "Proposal")?)
        .item(&menu_item(
            app,
            "neditor-wizard-rfp-response",
            "RFP Response",
        )?)
        .item(&menu_item(
            app,
            "neditor-wizard-tender-response",
            "Tender Response",
        )?)
        .separator()
        .item(&menu_item(
            app,
            "neditor-wizard-lesson-plan",
            "Lesson Plan",
        )?)
        .item(&menu_item(
            app,
            "neditor-wizard-lesson-content",
            "Lesson Content",
        )?)
        .item(&menu_item(
            app,
            "neditor-wizard-technical-textbook",
            "Technical Textbook",
        )?)
        .separator()
        .item(&menu_item(app, "neditor-wizard-novel", "Novel")?)
        .item(&menu_item(
            app,
            "neditor-wizard-podcast-script",
            "Podcast Script",
        )?)
        .item(&menu_item(
            app,
            "neditor-wizard-movie-script",
            "Movie Script",
        )?)
        .build()?;

    let writing_tools_menu = SubmenuBuilder::new(app, "Writing Tools")
        .item(&menu_item(app, "neditor-insert-table", "Insert Table")?)
        .item(&menu_item(
            app,
            "neditor-open-table-editor",
            "Open Table Editor",
        )?)
        .item(&menu_item(
            app,
            "neditor-edit-table-at-cursor",
            "Edit Table at Cursor",
        )?)
        .item(&menu_item(
            app,
            "neditor-edit-table-cell-at-cursor",
            "Edit Table Cell at Cursor",
        )?)
        .item(&menu_item(
            app,
            "neditor-go-to-source-table",
            "Go to Source Table",
        )?)
        .item(&menu_item(
            app,
            "neditor-insert-code-fence",
            "Insert Code Fence",
        )?)
        .item(&menu_item(
            app,
            "neditor-insert-equation",
            "Insert Equation",
        )?)
        .item(&menu_item(
            app,
            "neditor-insert-toc",
            "Insert Table of Contents",
        )?)
        .item(&menu_item(
            app,
            "neditor-open-templates",
            "Transform Templates",
        )?)
        .item(&menu_item(
            app,
            "neditor-install-transform-handlers",
            "Install Transform Handlers",
        )?)
        .item(&document_wizards_menu)
        .separator()
        .item(&menu_item(
            app,
            "neditor-read-selection-aloud",
            "Read Selection Aloud",
        )?)
        .item(&menu_item(
            app,
            "neditor-read-document-aloud",
            "Read Document Aloud",
        )?)
        .item(&menu_item(app, "neditor-stop-reading", "Stop Reading")?)
        .separator()
        .item(&menu_item(app, "neditor-open-docs-live", "Docs Live")?)
        .item(&menu_item(
            app,
            "neditor-open-deep-research",
            "Deep Research",
        )?)
        .item(&menu_item(
            app,
            "neditor-open-agent-workspace",
            "AI Agent Workspace",
        )?)
        .item(&menu_item(
            app,
            "neditor-ai-create-document",
            "AI Create Document",
        )?)
        .item(&menu_item(app, "neditor-clean-ai-paste", "Clean AI Paste")?)
        .build()?;

    let quality_menu = SubmenuBuilder::new(app, "Quality")
        .item(&menu_item(
            app,
            "neditor-run-qa-review",
            "Run QA Recommendations",
        )?)
        .item(&menu_item(
            app,
            "neditor-insert-qa-report",
            "Insert QA Report",
        )?)
        .item(&menu_item(
            app,
            "neditor-improve-with-agent",
            "Improve with Agent",
        )?)
        .separator()
        .item(&menu_item(
            app,
            "neditor-prepare-release-metadata",
            "Prepare Release Metadata",
        )?)
        .item(&menu_item(
            app,
            "neditor-insert-release-audit",
            "Insert Release Audit",
        )?)
        .build()?;

    let help_menu = SubmenuBuilder::new(app, "Help")
        .item(&menu_item(
            app,
            "neditor-start-workspace",
            "Start Workspace",
        )?)
        .item(&menu_item(app, "neditor-open-help", "NEditor Help Center")?)
        .item(&menu_item(app, "neditor-guided-demo", "Guided Demo")?)
        .item(&menu_item(
            app,
            "neditor-open-showcase",
            "Open Capability Showcase",
        )?)
        .separator()
        .item(&menu_item(
            app,
            "neditor-help-getting-started",
            "Getting Started",
        )?)
        .item(&menu_item(app, "neditor-help-docs-live", "Docs Live")?)
        .item(&menu_item(
            app,
            "neditor-help-exports",
            "Export and Publishing",
        )?)
        .item(&menu_item(
            app,
            "neditor-help-shortcuts",
            "Keyboard Shortcuts",
        )?)
        .build()?;

    Menu::with_items(
        app,
        &[
            &file_menu,
            &edit_menu,
            &view_menu,
            &writing_tools_menu,
            &quality_menu,
            &help_menu,
        ],
    )
}

fn menu_item<R: Runtime>(
    app: &AppHandle<R>,
    id: &'static str,
    label: &'static str,
) -> tauri::Result<tauri::menu::MenuItem<R>> {
    MenuItemBuilder::with_id(id, label).build(app)
}

fn write_desktop_smoke_report(app: &tauri::App) {
    let Ok(report_path) = std::env::var("NEDITOR_DESKTOP_SMOKE_REPORT") else {
        return;
    };
    let window = app.get_webview_window("main");
    let package_info = app.package_info();
    let payload = serde_json::json!({
        "generatedAt": chrono::Utc::now().to_rfc3339(),
        "packageName": package_info.name,
        "version": package_info.version.to_string(),
        "identifier": app.config().identifier,
        "window": window.as_ref().map(|item| serde_json::json!({
            "label": item.label(),
            "title": item.title().ok(),
            "visible": item.is_visible().ok(),
            "innerSize": item.inner_size().ok().map(|size| serde_json::json!({
                "width": size.width,
                "height": size.height,
            })),
            "scaleFactor": item.scale_factor().ok(),
        })),
    });
    if let Some(parent) = std::path::Path::new(&report_path).parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(serialized) = serde_json::to_string_pretty(&payload) {
        let _ = std::fs::write(report_path, format!("{serialized}\n"));
    }
}

#[tauri::command]
fn write_desktop_ui_smoke_report(payload: serde_json::Value) -> Result<(), String> {
    let Ok(report_path) = std::env::var("NEDITOR_DESKTOP_UI_SMOKE_REPORT") else {
        return Ok(());
    };
    write_guarded_desktop_report(report_path, payload)
}

#[tauri::command]
fn desktop_workflow_smoke_enabled() -> bool {
    std::env::var("NEDITOR_DESKTOP_WORKFLOW_SMOKE_REPORT").is_ok()
}

#[tauri::command]
fn desktop_workflow_smoke_autorun_enabled() -> bool {
    std::env::var("NEDITOR_DESKTOP_WORKFLOW_SMOKE_REPORT").is_ok()
        && std::env::var("NEDITOR_DESKTOP_WORKFLOW_DISABLE_AUTORUN").is_err()
}

#[tauri::command]
fn desktop_workflow_smoke_file_path(extension: String) -> Result<Option<String>, String> {
    desktop_workflow_smoke_artifact_path("native-workflow-file", extension)
}

#[tauri::command]
fn desktop_workflow_smoke_named_path(
    file_stem: String,
    extension: String,
) -> Result<Option<String>, String> {
    let safe_file_stem = file_stem
        .trim()
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || *ch == '-' || *ch == '_')
        .collect::<String>();
    if safe_file_stem.is_empty() {
        return Err("desktop workflow smoke file stem is empty".to_string());
    }
    desktop_workflow_smoke_artifact_path(&safe_file_stem, extension)
}

#[tauri::command]
fn desktop_workflow_smoke_export_path(extension: String) -> Result<Option<String>, String> {
    desktop_workflow_smoke_artifact_path("native-workflow-export", extension)
}

#[tauri::command]
fn emit_desktop_workflow_smoke_menu_command(app: AppHandle, command: String) -> Result<(), String> {
    if std::env::var("NEDITOR_DESKTOP_WORKFLOW_SMOKE_REPORT").is_err() {
        return Err("desktop workflow smoke menu command is disabled".to_string());
    }
    if !command.starts_with("neditor-") {
        return Err("desktop workflow smoke menu command must be an NEditor command".to_string());
    }
    app.emit("neditor-menu-command", command)
        .map_err(|error| format!("failed to emit desktop workflow smoke menu command: {error}"))
}

fn desktop_workflow_smoke_artifact_path(
    file_stem: &str,
    extension: String,
) -> Result<Option<String>, String> {
    let Ok(report_path) = std::env::var("NEDITOR_DESKTOP_WORKFLOW_SMOKE_REPORT") else {
        return Ok(None);
    };
    let safe_extension = extension
        .trim()
        .trim_start_matches('.')
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric())
        .collect::<String>();
    if safe_extension.is_empty() {
        return Err("desktop workflow smoke export extension is empty".to_string());
    }
    let mut output_path = std::path::PathBuf::from(report_path);
    output_path.set_file_name(format!("{file_stem}.{safe_extension}"));
    Ok(Some(path_to_string(&output_path)))
}

#[tauri::command]
fn write_desktop_workflow_smoke_report(payload: serde_json::Value) -> Result<(), String> {
    let Ok(report_path) = std::env::var("NEDITOR_DESKTOP_WORKFLOW_SMOKE_REPORT") else {
        return Ok(());
    };
    write_guarded_desktop_report(report_path, payload)
}

fn write_guarded_desktop_report(
    report_path: String,
    payload: serde_json::Value,
) -> Result<(), String> {
    let payload = serde_json::json!({
        "generatedAt": chrono::Utc::now().to_rfc3339(),
        "payload": payload,
    });
    if let Some(parent) = std::path::Path::new(&report_path).parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let serialized = serde_json::to_string_pretty(&payload).map_err(|error| error.to_string())?;
    std::fs::write(report_path, format!("{serialized}\n")).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests;
