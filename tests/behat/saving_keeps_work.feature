@local @local_unifiedgrader @local_unifiedgrader_critical @javascript
Feature: Saving part-way through marking keeps the teacher's work
  As a teacher who saves often while marking
  I want every save to keep what I typed and nothing I did not type
  So that no feedback is lost and no criterion turns into a zero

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
    And a marking guide is attached to "Essay 1" with criteria:
      | shortname     | maxscore |
      | Argumentation | 10       |
      | Sources       | 10       |

  Scenario: A criterion without a score stays without one after saving and reloading
    Given I log in as "teacher1"
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    When I set the rubric score for "Argumentation" to "7"
    And I click in the remark for "Sources"
    And I type "Not scored yet."
    And I save in the Unified Grader
    And I save in the Unified Grader
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    Then the rubric score for "Argumentation" should be "7"
    And the rubric score for "Sources" should be ""
    And the remark for "Sources" should be "Not scored yet."

  Scenario: A score of zero the teacher typed is kept
    Given I log in as "teacher1"
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    When I set the rubric score for "Argumentation" to "0"
    And I save in the Unified Grader
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    Then the rubric score for "Argumentation" should be "0"
    And the rubric score for "Sources" should be ""

  Scenario: Text typed while a save is running is saved too
    Given I log in as "teacher1"
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    And saves in the Unified Grader take "2" seconds
    When I click in the remark for "Argumentation"
    And I type "First part."
    And I save and type " Second part." in the remark for "Argumentation" before it is done
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    Then the remark for "Argumentation" should be "First part. Second part."

  Scenario: Saved overall feedback shows after saving, and saving again keeps it
    Given I log in as "teacher1"
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    When I expand the overall feedback
    And I click in the overall feedback editor
    And I type "Overall feedback marker"
    And I save in the Unified Grader
    Then the overall feedback is shown as a saved card
    And I should see "Overall feedback marker"
    When I save in the Unified Grader
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    Then the overall feedback is shown as a saved card
    And I should see "Overall feedback marker"

  Scenario: An automatic save leaves the overall feedback open while the teacher writes it
    Given I log in as "teacher1"
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    And saves in the Unified Grader take "1" seconds
    When I expand the overall feedback
    And I set the rubric score for "Argumentation" to "7"
    And I click in the overall feedback editor
    And I type "First part."
    # Leaving the marking guide saves it by itself, with the feedback so far.
    And the Unified Grader has nothing left to save
    Then the overall feedback is open for editing
    When I type " Second part."
    And I save in the Unified Grader
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    Then I should see "First part. Second part."
    And the rubric score for "Argumentation" should be "7"

  Scenario: An editor that lost its text does not empty the saved feedback
    Given "student1" has been graded with feedback "Seeded feedback marker" on "Essay 1"
    And I log in as "teacher1"
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    And the overall feedback is shown as a saved card
    When the overall feedback editor loses its text
    And I set the rubric score for "Argumentation" to "6"
    And I save in the Unified Grader
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    Then I should see "Seeded feedback marker"

  Scenario: Feedback the teacher clears is saved as empty
    Given "student1" has been graded with feedback "Seeded feedback marker" on "Essay 1"
    And I log in as "teacher1"
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    When I click on "[data-action=edit-feedback]" "css_element"
    And the overall feedback is open for editing
    And I clear the overall feedback editor
    And I save in the Unified Grader
    And I am on the Unified Grader for activity "Essay 1"
    And the marking panel has loaded
    Then I should not see "Seeded feedback marker"
