//! Run against a foreground native fixture, with the original clipboard backed up by
//! the fixture runner. Kept ignored in ordinary test runs because it reads OS state.
#[allow(dead_code)]
#[path = "../src/input.rs"]
mod input;

#[test]
#[ignore = "requires a foreground selection fixture and CLIPLINGO_EXPECT_* environment"]
fn captures_foreground_input() {
    println!(
        "selection permission: {:?}",
        on_selected_text::check_permissions()
    );
    let expected_source = std::env::var("CLIPLINGO_EXPECT_SOURCE").expect("fixture source");
    let expected_text = std::env::var("CLIPLINGO_EXPECT_TEXT").expect("fixture text");
    let expected_clipboard =
        std::env::var("CLIPLINGO_EXPECT_CLIPBOARD").expect("fixture clipboard");
    let captured = input::capture_current_input().expect("capture current input");
    assert_eq!(captured.kind, "text");
    assert_eq!(captured.source, expected_source);
    assert_eq!(captured.text.as_deref(), Some(expected_text.as_str()));
    assert_eq!(
        arboard::Clipboard::new().unwrap().get_text().unwrap(),
        expected_clipboard
    );
    println!(
        "native capture: {} (selection and clipboard preservation verified)",
        captured.source
    );
}
