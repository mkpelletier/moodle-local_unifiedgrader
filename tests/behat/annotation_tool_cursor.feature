@local @local_unifiedgrader @javascript
Feature: The mouse cursor shows the annotation tool in use
  As a teacher marking a PDF
  I want the cursor to show which tool I have picked
  So that I can tell what a click will do before I make it

  Background:
    Given the following "courses" exist:
      | fullname        | shortname  | category |
      | Annotation Test | annot_test | 0        |
    And the following "users" exist:
      | username | firstname | lastname | email                |
      | teacher1 | Tess      | Acher    | teacher1@example.com |
      | student1 | Stu       | Dent     | student1@example.com |
    And the following "course enrolments" exist:
      | user     | course     | role           |
      | teacher1 | annot_test | editingteacher |
      | student1 | annot_test | student        |
    And the following "activities" exist:
      | activity | name           | intro  | course     | idnumber | submissiondrafts |
      | assign   | Annotation PDF | Try me | annot_test | annot1   | 0                |
    And the following config values are set as admin:
      | enable_assign | 1 | local_unifiedgrader |

  Scenario: Each tool changes the cursor, and Select text puts it back
    Given I have submitted a PDF as "student1" to "Annotation PDF"
    And I log in as "teacher1"
    And I am on the Unified Grader for activity "Annotation PDF"
    And the marking panel has loaded
    And I wait until ".local-unifiedgrader-segtools:not(.d-none) [data-segtool=\"highlight\"]" "css_element" exists
    Then the text cursor should be plain
    When I click on "[data-segtool=\"highlight\"]" "css_element"
    Then the text cursor should show the tool
    # Margins and gaps between words too, not only over the words.
    And the cursor over a blank part of the PDF page should show the tool
    When I click on "[data-segtool=\"comment\"]" "css_element"
    Then the text cursor should show the tool
    When I click on "[data-segtool=\"pen\"]" "css_element"
    Then the active annotation layer should report tool "pen"
    And the drawing cursor should show the tool
    When I click on "[data-segtool=\"annotmove\"]" "css_element"
    Then the drawing cursor should be "default"
    When I click on "[data-segtool=\"select\"]" "css_element"
    Then the text cursor should be plain
    And the cursor over a blank part of the PDF page should be plain
