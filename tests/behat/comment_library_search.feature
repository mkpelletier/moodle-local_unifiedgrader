@local @local_unifiedgrader @javascript
Feature: Finding comment library comments by typing
  As a teacher with a large comment library
  I want to type a few words to find a saved comment
  So that I do not have to scroll the whole library for it

  Background:
    Given the following "courses" exist:
      | fullname    | shortname | category |
      | Test Course | TC101     | 0        |
    And the following "users" exist:
      | username | firstname | lastname | email                |
      | teacher1 | Teach     | One      | teacher1@example.com |
      | student1 | Stu       | Dent     | student1@example.com |
    And the following "course enrolments" exist:
      | user     | course | role           |
      | teacher1 | TC101  | editingteacher |
      | student1 | TC101  | student        |
    And the following "activities" exist:
      | activity | name    | course | idnumber | grade | assignfeedback_comments_enabled |
      | assign   | Essay 1 | TC101  | a1       | 20    | 1                               |
    And "teacher1" has these comments in the comment library:
      | content                                        |
      | Your thesis is weak and needs a clearer claim. |
      | Great structure throughout.                    |
      | Cite your sources in the required style.       |
    And I log in as "teacher1"

  Scenario: Searching the library popout and inserting with the keyboard
    Given a marking guide is attached to "Essay 1" with criteria:
      | shortname     | maxscore |
      | Argumentation | 10       |
    When I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    And I open the comment library for "Argumentation"
    # The search box has focus as the popout opens; the words match in any order.
    And I type "weak thesis"
    Then I should see "Your thesis is weak" in the ".local-unifiedgrader-clib-popout" "css_element"
    And I should not see "Great structure throughout." in the ".local-unifiedgrader-clib-popout" "css_element"
    When I press the enter key
    Then the remark for "Argumentation" should be "Your thesis is weak and needs a clearer claim."

  Scenario: Deleting a comment is confirmed in the library itself, not in a dialogue on top of it
    Given a marking guide is attached to "Essay 1" with criteria:
      | shortname     | maxscore |
      | Argumentation | 10       |
    When I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    And I open the comment library for "Argumentation"
    And I click on "Manage Library" "button"
    And I set the field "Search comments…" in the ".modal.show" "css_element" to "structure"
    And I click on "[data-region='clib-comment-list'] .btn-outline-danger" "css_element"
    Then I should see "Are you sure you want to delete this comment?" in the "[data-region='clib-ask']" "css_element"
    When I click on "Cancel" "button" in the "[data-region='clib-ask']" "css_element"
    Then "[data-region='clib-ask']" "css_element" should not exist
    And I should see "Great structure throughout." in the "[data-region='clib-comment-list']" "css_element"
    When I click on "[data-region='clib-comment-list'] .btn-outline-danger" "css_element"
    And I click on "Delete" "button" in the "[data-region='clib-ask']" "css_element"
    Then I should not see "Great structure throughout." in the "[data-region='clib-comment-list']" "css_element"

  Scenario: Escape clears the search, then closes the popout
    Given a marking guide is attached to "Essay 1" with criteria:
      | shortname     | maxscore |
      | Argumentation | 10       |
    When I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    And I open the comment library for "Argumentation"
    And I type "nothing like this"
    Then I should see "No matching comments." in the ".local-unifiedgrader-clib-popout" "css_element"
    When I press the escape key
    Then I should see "Great structure throughout." in the ".local-unifiedgrader-clib-popout" "css_element"
    When I press the escape key
    Then ".local-unifiedgrader-clib-popout" "css_element" should not be visible

  Scenario: Suggestions follow the line being typed in a remark
    Given a marking guide is attached to "Essay 1" with criteria:
      | shortname     | maxscore |
      | Argumentation | 10       |
    When I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    And I click in the remark for "Argumentation"
    And I type "Opening line."
    And I press the enter key
    And I type "sources cite"
    Then I should see "Cite your sources in the required style." in the ".ug-autocomplete-dropdown" "css_element"
    When I press the down key
    And I press the enter key
    Then the remark for "Argumentation" should be "Opening line.\nCite your sources in the required style."

  Scenario: A backslash lists library comments in the overall feedback
    When I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    And I click in the overall feedback editor
    And I type "\structure"
    Then I should see "Great structure throughout." in the ".tox-autocompleter" "css_element"
    When I press the enter key
    Then the overall feedback editor should contain "Great structure throughout."
    And the overall feedback editor should not contain a backslash

  Scenario: Saved feedback shows when it was last saved and by whom
    Given "student1" has been graded with feedback "Seeded feedback marker" on "Essay 1"
    When I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    Then the overall feedback is shown as a saved card
    And I should see "Last saved:" in the "[data-region=feedback-lastsaved]" "css_element"
    And I should see "by Admin User" in the "[data-region=feedback-lastsaved]" "css_element"
