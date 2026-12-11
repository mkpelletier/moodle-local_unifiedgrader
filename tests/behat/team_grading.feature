@local @local_unifiedgrader @javascript
Feature: Apply a grade to the whole team on a group assignment
  As a teacher
  I want the grade I give one member of a team to go to the whole team
  So that I don't have to grade each member of a group submission one by one

  Background:
    Given the following "courses" exist:
      | fullname    | shortname | category |
      | Test Course | TC101     | 0        |
    And the following "users" exist:
      | username | firstname | lastname | email                |
      | teacher1 | Teach     | One      | teacher1@example.com |
      | student1 | Ann       | Alpha    | student1@example.com |
      | student2 | Ben       | Beta     | student2@example.com |
      | student3 | Cat       | Gamma    | student3@example.com |
      | student4 | Dan       | Delta    | student4@example.com |
    And the following "course enrolments" exist:
      | user     | course | role           |
      | teacher1 | TC101  | editingteacher |
      | student1 | TC101  | student        |
      | student2 | TC101  | student        |
      | student3 | TC101  | student        |
      | student4 | TC101  | student        |
    And the following "groups" exist:
      | name   | course | idnumber |
      | Team A | TC101  | GA       |
    And the following "group members" exist:
      | user     | group |
      | student1 | GA    |
      | student2 | GA    |
      | student3 | GA    |
    And the following "activities" exist:
      | activity | name        | course | idnumber | grade | teamsubmission | preventsubmissionnotingroup | assignfeedback_comments_enabled |
      | assign   | Group Essay | TC101  | ge1      | 20    | 1              | 0                           | 1                               |
    And I log in as "teacher1"

  Scenario: A grade for one member is saved for the whole team
    When I am on the Unified Grader for activity "Group Essay" with student "student1"
    And the marking panel has loaded
    Then I should see "Apply grade and feedback to all 3 members of Team A"
    And the field "Apply grade and feedback to all 3 members of Team A" matches value "1"
    When I enter "15" as the overall grade
    Then "student1" should have the grade "15" on "Group Essay"
    And "student2" should have the grade "15" on "Group Essay"
    And "student3" should have the grade "15" on "Group Essay"
    And "student4" should have no grade on "Group Essay"

  Scenario: With the switch off only the open student is graded, and it stays off
    When I am on the Unified Grader for activity "Group Essay" with student "student1"
    And the marking panel has loaded
    And I set the field "Apply grade and feedback to all 3 members of Team A" to "0"
    And I enter "12" as the overall grade
    Then "student1" should have the grade "12" on "Group Essay"
    And "student2" should have no grade on "Group Essay"
    When I reload the page
    And the marking panel has loaded
    Then the field "Apply grade and feedback to all 3 members of Team A" matches value "0"

  Scenario: A student without a team is graded alone
    When I am on the Unified Grader for activity "Group Essay" with student "student4"
    And the marking panel has loaded
    Then I should see "This student is not in exactly one group, so only they are graded."
    And the "[data-action=apply-to-team]" "css_element" should be disabled

  Scenario: Replacing a team mate's own grade is confirmed first
    Given "student2" has been graded with feedback "Ben's own work" on "Group Essay"
    When I am on the Unified Grader for activity "Group Essay" with student "student1"
    And the marking panel has loaded
    Then I should see "1 other member has their own grade or feedback; saving replaces it."
    When I enter "18" as the overall grade
    Then I should see "Replace team members' grades?"
    When I click on "Replace for the whole team" "button" in the ".modal-dialog" "css_element"
    And I wait until the page is ready
    Then "student2" should have the grade "18" on "Group Essay"
    And "student3" should have the grade "18" on "Group Essay"

  Scenario: Choosing this student only keeps the team mate's grade and turns the switch off
    Given "student2" has been graded with feedback "Ben's own work" on "Group Essay"
    When I am on the Unified Grader for activity "Group Essay" with student "student1"
    And the marking panel has loaded
    And I enter "18" as the overall grade
    And I click on "Save for this student only" "button" in the ".modal-dialog" "css_element"
    And I wait until the page is ready
    Then "student1" should have the grade "18" on "Group Essay"
    And "student2" should have the grade "15" on "Group Essay"
    And "student3" should have no grade on "Group Essay"
    And the field "Apply grade and feedback to all 3 members of Team A" matches value "0"
